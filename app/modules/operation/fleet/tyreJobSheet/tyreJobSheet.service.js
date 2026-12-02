const AppError = require("../../../../shared/errors/AppError");
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const prisma = require("../../../../shared/prisma/prisma");
const {
    resolveTyreModelNsd,
    calculateTyreCurrentCost,
    validateNsdNotIncreased,
} = require("../../../masterData/fleet/tyreMaster/tyreCostHelper");

const tyreJobSheetService = {};

tyreJobSheetService.updateTyreReading = async (body) => {
    try {
        const {
            tyreJobSheetHeaderId,
            tyreDetails = [],
            submit = false,
            updateBy,
            updateById,
        } = body;

        if (!Array.isArray(tyreDetails) || !tyreDetails.length) {
            throw AppError.badRequest("tyreDetails must be a non-empty array");
        }

        tyreDetails.forEach((item, index) => {
            if (!item.tyreJobSheetDetailId) {
                throw AppError.badRequest("tyreJobSheetDetailId is required");
            }
            if (!item.currentWheelPositionId) {
                throw AppError.badRequest("currentWheelPosition is required at row index " + index);
            }
            if (item.currentPSI === undefined || item.currentPSI === null) {
                throw AppError.badRequest("currentPSI is required at row index " + index);
            }
            if (item.currentNSD === undefined || item.currentNSD === null) {
                throw AppError.badRequest("currentNSD is required at row index " + index);
            }
        });

        // Check duplicate wheel positions within the request
        const wheelPositionIds = tyreDetails.map(item => item.currentWheelPositionId);
        const duplicateWheelPositions = wheelPositionIds.filter(
            (id, index) => wheelPositionIds.indexOf(id) !== index
        );

        if (duplicateWheelPositions.length) {
            throw AppError.badRequest(
                "Same wheel position cannot be assigned to multiple tyres"
            );
        }

        return await prisma.$transaction(async (tx) => {

            const detailIds = tyreDetails.map((d) => d.tyreJobSheetDetailId);

            // 1. Fetch existing details and validate existence
            const existingDetails = await tx.FLT_Tyre_Detail.findMany({
                where: { id: { in: detailIds } },
                include: {
                    tyreJobSheetHeader: {
                        select: { id: true, statusId: true, status: { select: { codeValue: true } } },
                    },
                    tyre: {
                        include: {
                            tyreItem: {
                                include: {
                                    model: true,
                                },
                            },
                        },
                    },
                },
            });

            if (existingDetails.length !== detailIds.length) {
                const foundIds = new Set(existingDetails.map((d) => d.id));
                const missing = detailIds.filter((id) => !foundIds.has(id));
                throw AppError.notFound(`Tyre JobSheet detail(s) not found: ${missing.join(", ")}`);
            }

            const existingMap = new Map(existingDetails.map((d) => [d.id, d]));

            // 2. Ensure all rows belong to the same jobsheet header (safety check)
            const headerIds = new Set(existingDetails.map((d) => d.tyreJobSheetHeaderId));
            if (headerIds.size > 1) {
                throw AppError.badRequest("All tyreDetails must belong to the same TyreJobSheet");
            }
            const resolvedHeaderId = tyreJobSheetHeaderId || [...headerIds][0];

            // 3. Do not modify an already-submitted jobsheet
            const headerStatus = existingDetails[0]?.tyreJobSheetHeader?.status?.codeValue;
            if (headerStatus === "Submitted" || headerStatus === "Closed") {
                throw AppError.badRequest("This TyreJobSheet has already been submitted or closed.");
            }

            // 4. Check if all details have readings before submission
            if (submit === true) {
                const allDetailsForHeader = await tx.FLT_Tyre_Detail.findMany({
                    where: { tyreJobSheetHeaderId: resolvedHeaderId },
                    select: { id: true },
                });

                const allDetailIds = new Set(allDetailsForHeader.map((d) => d.id));
                const submittedIds = new Set(detailIds);

                const missingDetailIds = [...allDetailIds].filter((id) => !submittedIds.has(id));

                if (missingDetailIds.length) {
                    throw AppError.badRequest(
                        `Cannot submit — reading missing for ${missingDetailIds.length} tyre(s). Please provide readings for all tyres before submitting.`
                    );
                }
            }

            // 5. Update each detail row + tyre master
            const updatedDetails = [];

            for (const item of tyreDetails) {
                const detail = existingMap.get(item.tyreJobSheetDetailId);

                if (!detail.tyreId) {
                    throw AppError.badRequest(
                        `Detail row ${item.tyreJobSheetDetailId} is not linked to a tyre master record`
                    );
                }

                const newNSD = Number(item.currentNSD);
                const previousNSD = (detail.tyre?.currentDepth !== null && detail.tyre?.currentDepth !== undefined)
                    ? Number(detail.tyre.currentDepth)
                    : Number(detail.lastNSD ?? 0);

                validateNsdNotIncreased(newNSD, previousNSD, `tyre '${detail.tyreNumber || detail.tyre?.tyreNumber}'`);

                let newCurrentCost = detail.tyre?.currentCost;
                if (previousNSD > 0 && newNSD < previousNSD) {
                    const modelNsd = await resolveTyreModelNsd(tx, detail.tyre, { previousDepth: previousNSD });
                    const purchaseCost = Number(detail.tyre?.purchaseCost || detail.tyre?.currentCost || 0);
                    if (purchaseCost > 0 && modelNsd > 0) {
                        newCurrentCost = calculateTyreCurrentCost({
                            purchaseCost,
                            modelNsd,
                            currentNsd: newNSD,
                            fallbackCost: detail.tyre?.currentCost,
                        });
                    }
                }

                const wpDate = item.currentWPDate ? new Date(item.currentWPDate) : new Date();

                const tyreMasterUpdateData = {
                    wheelPositionId: item.currentWheelPositionId,
                    wheelPositionDate: wpDate,
                    psi: Number(item.currentPSI),
                    currentDepth: newNSD,
                    updateBy: updateBy,
                    updateAt: new Date(),
                };
                if (newCurrentCost !== undefined && newCurrentCost !== null) {
                    tyreMasterUpdateData.currentCost = newCurrentCost;
                }

                await tx.MST_FLT_Tyre_Master.update({
                    where: { id: detail.tyreId },
                    data: tyreMasterUpdateData,
                });

                const updatedDetail = await tx.FLT_Tyre_Detail.update({
                    where: { id: item.tyreJobSheetDetailId },
                    data: {
                        currentWheelPositionId: item.currentWheelPositionId,
                        currentWPDate: wpDate,
                        currentPSI: Number(item.currentPSI),
                        currentNSD: Number(item.currentNSD),
                        updateBy: updateBy,
                        updateAt: new Date(),
                    },
                });

                updatedDetails.push(updatedDetail);
            }

            // 6. JobSheet status update (submit flag)
            let updatedHeader;

            if (submit === true) {
                const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                    where: {
                        codeType: "TyreJobSheetStatus",
                        codeValue: "Submitted",
                    },
                });

                if (!submittedStatus) {
                    throw AppError.notFound("Submitted TyreJobSheet status not found");
                }

                updatedHeader = await tx.FLT_Tyre_JobSheet_Header.update({
                    where: { id: resolvedHeaderId },
                    data: {
                        statusId: submittedStatus.id,
                        submit: true,
                        actualCompletionDate: new Date(),
                        updateBy,
                        updateAt: new Date(),
                    },
                });
            } else {
                updatedHeader = await tx.FLT_Tyre_JobSheet_Header.update({
                    where: { id: resolvedHeaderId },
                    data: {
                        submit: false,
                        updateBy,
                        updateAt: new Date(),
                    },
                });
            }

            return {
                message: submit
                    ? "Tyre reading(s) updated and JobSheet submitted successfully"
                    : "Tyre reading(s) updated successfully",
                data: {
                    tyreJobSheetHeader: updatedHeader,                },
            };
        });
    } catch (err) {
        throw commonErrorHandler(err, "TyreJobSheet", "updateTyreReading");
    }
};
module.exports = tyreJobSheetService;
const AppError = require("../../../../shared/errors/AppError");

function validateCreatePayload(body) {
    if (!body.vehicleNumber || !String(body.vehicleNumber).trim())
        throw AppError.badRequest("vehicleNumber is required");
    if (!body.advanceTypeId)
        throw AppError.badRequest("advanceTypeId is required");
    if (!body.advancePurposeId)
        throw AppError.badRequest("advancePurposeId is required");
}

function validateCancelPayload(body) {
    const remark = String(body.remark || "").trim();
    if (!remark) throw AppError.badRequest("remark is required");
    return remark;
}

function validateDisbursePayload(body) {
    if (!body.advanceRequestId)
        throw AppError.badRequest("advanceRequestId is required");

    const source = String(body.disburseSource || "").trim();
    if (!source)
        throw AppError.badRequest("disburseSource is required");

    if (source === "Fuel") {
        if (!body.disburseLtr || Number(body.disburseLtr) <= 0)
            throw AppError.badRequest("disburseLtr must be greater than 0 for Fuel disburse");
    } else {
        if (!body.disburseAmount || Number(body.disburseAmount) <= 0)
            throw AppError.badRequest("disburseAmount must be greater than 0");
    }
}

module.exports = {
    validateCreatePayload,
    validateCancelPayload,
    validateDisbursePayload,
};

'use strict';

const prisma = require('../../../../shared/prisma/prisma');
const AppError = require('../../../../shared/errors/AppError');
const statusHandlerService = require('../../configuration/statusHandler/statusHandler.service');

async function validateStationaryStatusTransition(tx, currentStatus, nextStatus, user) {
    if (statusHandlerService?.validateNextStatusTransition) {
        try {
            await statusHandlerService.validateNextStatusTransition({
                documentType: 'Stationary',
                currentStatus,
                nextStatus,
                clientId: user?.clientId ?? 1000,
                companyId: user?.companyId,
                tx
            });
        } catch (err) {
            const msg = String(err.message || '');
            if (
                msg.includes('Status handler is not defined') ||
                msg.includes('Document type not found')
            ) {
                return;
            }
            throw err;
        }
    }
}

/**
 * Generate all leaf numbers in "Unused" status for a stationary book
 */
async function generateLeavesForBook(tx, stationaryBook) {
    let natureCode = String(stationaryBook.nature?.codeValue || '').toUpperCase();
    if (!natureCode && stationaryBook.natureId) {
        const natureRec = await tx.MST_GBL_GeneralCode.findUnique({
            where: { id: stationaryBook.natureId },
            select: { codeValue: true }
        });
        natureCode = String(natureRec?.codeValue || '').toUpperCase();
    }

    if (natureCode === 'MANUAL' || (natureCode && natureCode !== 'SERIES')) {
        return 0;
    }

    const unusedStatus = await tx.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: 'LeafStatus',
            codeValue: { equals: 'Unused', mode: 'insensitive' },
            deleted: false
        }
    });

    if (!unusedStatus) {
        throw AppError.notFound("Status 'Unused' with codeType 'LeafStatus' not found in General Code");
    }

    const existingCount = await tx.MST_OPS_Stationary_Leaf.count({
        where: { stationaryBookId: stationaryBook.id }
    });

    if (existingCount > 0) {
        return existingCount;
    }

    const startNum = stationaryBook.startNumber;
    const endNum = stationaryBook.endNumber;
    const leafPrefix = stationaryBook.prefix !== undefined && stationaryBook.prefix !== null ? String(stationaryBook.prefix).trim() : '';
    const leafSuffix = stationaryBook.suffix !== undefined && stationaryBook.suffix !== null ? String(stationaryBook.suffix).trim() : '';
    const safePadding = Number.isFinite(Number(stationaryBook.padding)) && Number(stationaryBook.padding) > 0
        ? Number(stationaryBook.padding)
        : 0;

    const leaves = [];
    for (let num = startNum; num <= endNum; num++) {
        const paddedNum = safePadding > 0 ? String(num).padStart(safePadding, '0') : String(num);
        leaves.push({
            leafNumber: `${leafPrefix}${paddedNum}${leafSuffix}`,
            statusId: unusedStatus.id,
            stationaryBookId: stationaryBook.id
        });
    }

    if (leaves.length > 0) {
        await tx.MST_OPS_Stationary_Leaf.createMany({
            data: leaves
        });
    }

    return leaves.length;
}

/**
 * Add Stationary Book
 * - If submit is true: Status is 'Submitted' and leaves table (Unused status) is generated
 * - If submit is false: Status is 'Created' (Save draft) and leaves table is NOT generated
 */
const addStationary = async (body = {}, user = {}) => {
    const {
        bookName,
        bookTypeId,
        bookForId,
        natureId,
        prefix,
        suffix,
        startNumber,
        endNumber,
        padding,
        startDate,
        endDate,
        statusId,
        branchId,
        customerId,
        submit
    } = body;

    const isSubmit = Boolean(submit);

    if (!bookName || typeof bookName !== 'string' || !bookName.trim()) {
        throw AppError.badRequest('bookName is required');
    }
    if (!bookTypeId) {
        throw AppError.badRequest('bookTypeId is required');
    }
    if (!bookForId) {
        throw AppError.badRequest('bookForId is required');
    }
    if (!natureId) {
        throw AppError.badRequest('natureId is required');
    }
    if (startNumber === undefined || startNumber === null || isNaN(Number(startNumber))) {
        throw AppError.badRequest('startNumber is required and must be a number');
    }
    if (endNumber === undefined || endNumber === null || isNaN(Number(endNumber))) {
        throw AppError.badRequest('endNumber is required and must be a number');
    }

    const startNum = parseInt(startNumber, 10);
    const endNum = parseInt(endNumber, 10);

    if (startNum < 0 || endNum < 0) {
        throw AppError.badRequest('startNumber and endNumber must be non-negative');
    }
    if (startNum > endNum) {
        throw AppError.badRequest('startNumber cannot be greater than endNumber');
    }

    const totalLeaves = endNum - startNum + 1;
    if (totalLeaves > 10000) {
        throw AppError.badRequest('Cannot create more than 10,000 leaves in a single stationary book');
    }

    let parsedPadding = 0;
    if (padding !== undefined && padding !== null && String(padding).trim() !== '') {
        parsedPadding = parseInt(padding, 10);
        if (isNaN(parsedPadding) || parsedPadding < 0) {
            throw AppError.badRequest('padding must be a non-negative number');
        }
    }

    if (!startDate || isNaN(new Date(startDate).getTime())) {
        throw AppError.badRequest('Valid startDate is required');
    }
    if (!endDate || isNaN(new Date(endDate).getTime())) {
        throw AppError.badRequest('Valid endDate is required');
    }

    const parsedStartDate = new Date(startDate);
    const parsedEndDate = new Date(endDate);
    if (parsedEndDate < parsedStartDate) {
        throw AppError.badRequest('endDate cannot be earlier than startDate');
    }

    return await prisma.$transaction(async (tx) => {
        // 1. Resolve status: 'Submitted' if submit is true, else 'Created' (or custom statusId if provided)
        let finalStatusId;
        if (isSubmit) {
            const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: 'StationaryStatus',
                    codeValue: { equals: 'Submitted', mode: 'insensitive' },
                    deleted: false
                }
            });
            if (!submittedStatus) {
                throw AppError.notFound("Status 'Submitted' with codeType 'StationaryStatus' not found in General Code");
            }
            await validateStationaryStatusTransition(tx, 'Created', 'Submitted', user);
            finalStatusId = submittedStatus.id;
        } else if (statusId && String(statusId).trim()) {
            const trimmedStatus = String(statusId).trim();
            let statusRecord;
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmedStatus)) {
                statusRecord = await tx.MST_GBL_GeneralCode.findFirst({
                    where: { id: trimmedStatus, deleted: false }
                });
            } else {
                statusRecord = await tx.MST_GBL_GeneralCode.findFirst({
                    where: {
                        codeType: 'StationaryStatus',
                        codeValue: { equals: trimmedStatus, mode: 'insensitive' },
                        deleted: false
                    }
                });
            }
            if (!statusRecord) {
                throw AppError.notFound(`Stationary status '${statusId}' not found in General Code`);
            }
            finalStatusId = statusRecord.id;
        } else {
            const createdStatus = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: 'StationaryStatus',
                    codeValue: { equals: 'Created', mode: 'insensitive' },
                    deleted: false
                }
            });
            if (!createdStatus) {
                throw AppError.notFound("Status 'Created' with codeType 'StationaryStatus' not found in General Code");
            }
            finalStatusId = createdStatus.id;
        }

        // 2. Create Stationary Book
        const stationaryData = {
            bookName: bookName.trim(),
            bookTypeId,
            bookForId,
            natureId,
            prefix: prefix !== undefined && prefix !== null ? String(prefix).trim() : '',
            suffix: suffix !== undefined && suffix !== null && String(suffix).trim() !== '' ? String(suffix).trim() : null,
            startNumber: startNum,
            endNumber: endNum,
            padding: parsedPadding,
            startDate: parsedStartDate,
            endDate: parsedEndDate,
            statusId: finalStatusId,
            branchId: branchId || null,
            customerId: customerId || null,
            clientId: user?.clientId ?? 1000,
            createdByRole: user?.role || 'SUPERADMIN',
            createdById: user?.id || 'System',
            createdBy: user?.name || 'System'
        };

        const createdStationary = await tx.MST_OPS_Stationary.create({
            data: stationaryData,
            include: {
                status: true,
                bookType: true,
                bookFor: true,
                nature: true
            }
        });

        // 3. Generate leaves ONLY if submitted (generateLeavesForBook checks nature SERIES vs MANUAL)
        let totalLeavesCreated = 0;
        if (isSubmit) {
            totalLeavesCreated = await generateLeavesForBook(tx, createdStationary);
        }

        return {
            ...createdStationary,
            totalLeavesCreated
        };
    });
};

/**
 * Update Stationary Book
 * - User can edit when status is 'Created'
 * - User CANNOT edit when status is 'Submitted' (only extend validity is allowed)
 * - If submit is true: Status transitions to 'Submitted' and leaves are generated in MST_OPS_Stationary_Leaf
 */
const updateStationary = async (id, body = {}, user = {}) => {
    if (!id || typeof id !== 'string') {
        throw AppError.badRequest('Valid stationary ID is required');
    }

    return await prisma.$transaction(async (tx) => {
        const existing = await tx.MST_OPS_Stationary.findUnique({
            where: { id },
            include: { status: true }
        });
        if (!existing || existing.deleted) {
            throw AppError.notFound('Stationary book not found');
        }

        const existingStatusCode = String(existing.status?.codeValue || '').toLowerCase();
        if (existingStatusCode === 'submitted') {
            throw AppError.unprocessable('Stationary book is already submitted and cannot be edited. Only validity extension is allowed.');
        }

        const {
            bookName,
            bookTypeId,
            bookForId,
            natureId,
            statusId,
            branchId,
            customerId,
            prefix,
            suffix,
            startNumber,
            endNumber,
            padding,
            startDate,
            endDate,
            submit
        } = body;

        const isSubmit = Boolean(submit);

        const updateData = {
            updateBy: user?.name || 'System',
            updateAt: new Date()
        };

        if (bookName !== undefined && bookName !== null) {
            if (!String(bookName).trim()) throw AppError.badRequest('bookName cannot be empty');
            updateData.bookName = String(bookName).trim();
        }
        if (prefix !== undefined && prefix !== null) updateData.prefix = String(prefix).trim();
        if (suffix !== undefined) updateData.suffix = suffix ? String(suffix).trim() : null;

        const newStart = startNumber !== undefined && startNumber !== null ? parseInt(startNumber, 10) : existing.startNumber;
        const newEnd = endNumber !== undefined && endNumber !== null ? parseInt(endNumber, 10) : existing.endNumber;

        if (startNumber !== undefined || endNumber !== undefined) {
            if (isNaN(newStart) || isNaN(newEnd)) {
                throw AppError.badRequest('startNumber and endNumber must be valid numbers');
            }
            if (newStart < 0 || newEnd < 0) {
                throw AppError.badRequest('startNumber and endNumber must be non-negative');
            }
            if (newStart > newEnd) {
                throw AppError.badRequest('startNumber cannot be greater than endNumber');
            }
            if (newEnd - newStart + 1 > 10000) {
                throw AppError.badRequest('Cannot create more than 10,000 leaves in a single stationary book');
            }
            if (startNumber !== undefined) updateData.startNumber = newStart;
            if (endNumber !== undefined) updateData.endNumber = newEnd;
        }

        if (padding !== undefined && padding !== null && String(padding).trim() !== '') {
            const parsedPadding = parseInt(padding, 10);
            if (isNaN(parsedPadding) || parsedPadding < 0) {
                throw AppError.badRequest('padding must be a non-negative number');
            }
            updateData.padding = parsedPadding;
        }

        const newStartDate = startDate ? new Date(startDate) : new Date(existing.startDate);
        const newEndDate = endDate ? new Date(endDate) : new Date(existing.endDate);

        if (startDate || endDate) {
            if (isNaN(newStartDate.getTime())) throw AppError.badRequest('Valid startDate is required');
            if (isNaN(newEndDate.getTime())) throw AppError.badRequest('Valid endDate is required');
            if (newEndDate < newStartDate) throw AppError.badRequest('endDate cannot be earlier than startDate');
            if (startDate) updateData.startDate = newStartDate;
            if (endDate) updateData.endDate = newEndDate;
        }

        // Map relation connects for Prisma update
        if (bookTypeId) {
            updateData.bookType = { connect: { id: bookTypeId } };
        }
        if (bookForId) {
            updateData.bookFor = { connect: { id: bookForId } };
        }
        if (natureId) {
            updateData.nature = { connect: { id: natureId } };
        }
        if (customerId !== undefined) {
            updateData.customer = customerId ? { connect: { id: customerId } } : { disconnect: true };
        }
        if (branchId !== undefined) {
            updateData.branch = branchId ? { connect: { id: branchId } } : { disconnect: true };
        }

        // Status handling
        if (isSubmit) {
            const submittedStatus = await tx.MST_GBL_GeneralCode.findFirst({
                where: {
                    codeType: 'StationaryStatus',
                    codeValue: { equals: 'Submitted', mode: 'insensitive' },
                    deleted: false
                }
            });
            if (!submittedStatus) {
                throw AppError.notFound("Status 'Submitted' with codeType 'StationaryStatus' not found in General Code");
            }
            await validateStationaryStatusTransition(tx, existing.statusId, submittedStatus.id, user);
            updateData.status = { connect: { id: submittedStatus.id } };
        } else if (statusId) {
            updateData.status = { connect: { id: statusId } };
        }

        const updated = await tx.MST_OPS_Stationary.update({
            where: { id },
            data: updateData,
            include: {
                status: true,
                bookType: true,
                bookFor: true,
                nature: true
            }
        });

        // Generate leaves upon submit (generateLeavesForBook checks nature SERIES vs MANUAL)
        let totalLeavesCreated = 0;
        if (isSubmit) {
            totalLeavesCreated = await generateLeavesForBook(tx, updated);
        }

        return {
            ...updated,
            totalLeavesCreated
        };
    });
};

/**
 * Extend validity (update endDate) of a Stationary Book
 */
const extendValidity = async (id, endDate, user = {}) => {
    if (!id || typeof id !== 'string') {
        throw AppError.badRequest('Valid stationary ID is required');
    }
    if (!endDate || isNaN(new Date(endDate).getTime())) {
        throw AppError.badRequest('Valid endDate is required');
    }

    const existing = await prisma.MST_OPS_Stationary.findUnique({
        where: { id },
        include: { status: true }
    });
    if (!existing || existing.deleted) {
        throw AppError.notFound('Stationary book not found');
    }

    const parsedEndDate = new Date(endDate);
    if (parsedEndDate <= new Date(existing.startDate)) {
        throw AppError.badRequest('endDate must be greater than startDate');
    }

    const updated = await prisma.MST_OPS_Stationary.update({
        where: { id },
        data: {
            endDate: parsedEndDate,
            updateBy: user?.name || 'System',
            updateAt: new Date()
        },
        include: {
            status: true,
            bookType: true,
            bookFor: true,
            nature: true
        }
    });

    return updated;
};

/**
 * Block a specific unused leaf number
 */
const blockUnusedLeaf = async (id, reason = null, user = {}) => {
    if (!id || typeof id !== 'string') {
        throw AppError.badRequest('Valid stationary leaf ID is required');
    }

    const leaf = await prisma.MST_OPS_Stationary_Leaf.findUnique({
        where: { id },
        include: {
            status: true,
            stationaryBook: true
        }
    });

    if (!leaf) {
        throw AppError.notFound('Stationary leaf not found');
    }

    const currentStatus = leaf.status?.codeValue?.toLowerCase();
    if (currentStatus === 'blocked') {
        throw AppError.badRequest(`Stationary leaf '${leaf.leafNumber}' is already blocked`);
    }
    if (currentStatus === 'used') {
        throw AppError.badRequest(`Cannot block stationary leaf '${leaf.leafNumber}' as it is already used`);
    }

    // Resolve "Blocked" status from GeneralCode
    const blockedStatus = await prisma.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: 'LeafStatus',
            codeValue: { equals: 'Blocked', mode: 'insensitive' },
            deleted: false
        }
    });

    if (!blockedStatus) {
        throw AppError.notFound("Status 'Blocked' with codeType 'LeafStatus' not found in General Code");
    }

    const updatedLeaf = await prisma.MST_OPS_Stationary_Leaf.update({
        where: { id },
        data: {
            statusId: blockedStatus.id
        },
        include: {
            status: true,
            stationaryBook: true
        }
    });

    return updatedLeaf;
};

/**
 * Delete Stationary Book
 * - Block deletion if stationary book is already Submitted
 */
const deleteStationary = async (id, user = {}) => {
    if (!id || typeof id !== 'string') {
        throw AppError.badRequest('Valid stationary ID is required');
    }

    const existing = await prisma.MST_OPS_Stationary.findUnique({
        where: { id },
        include: { status: true }
    });
    if (!existing || existing.deleted) {
        throw AppError.notFound('Stationary book not found');
    }

    const existingStatusCode = String(existing.status?.codeValue || '').toLowerCase();
    if (existingStatusCode === 'submitted') {
        throw AppError.unprocessable('Cannot delete a submitted stationary book. Only validity extension is allowed.');
    }

    return await prisma.MST_OPS_Stationary.update({
        where: { id },
        data: {
            deleted: true,
            deletedAt: new Date(),
            deletedBy: user?.name || 'System'
        }
    });
};

module.exports = {
    addStationary,
    updateStationary,
    extendValidity,
    blockUnusedLeaf,
    deleteStationary
};

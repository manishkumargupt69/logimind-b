const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');
const vendorEquipmentService = require('./vendorEquipment.service');
const prisma = require("../../../../shared/prisma/prisma");
const AppError = require("../../../../shared/errors/AppError");

const {
	fetchAllData,
	fetchById,
	deleteData
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_ACT_Vendor_Equipment' });

/**
 * @swagger
 * components:
 *   schemas:
 *     VendorEquipment:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         vendorId:
 *           type: string
 *         equipmentName:
 *           type: string
 *         equipmentType:
 *           type: string
 *         make:
 *           type: string
 *           nullable: true
 *         model:
 *           type: string
 *           nullable: true
 *         serialNumber:
 *           type: string
 *           nullable: true
 *         purchaseDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         amcUpto:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         isActive:
 *           type: boolean
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "uuid"
 *         vendorId: "vendor-uuid"
 *         equipmentName: "Excavator"
 *         equipmentType: "Heavy"
 *         make: "CAT"
 *         model: "320D"
 *         serialNumber: "SN123456"
 *         purchaseDate: "2025-01-01T00:00:00.000Z"
 *         amcUpto: "2026-01-01T00:00:00.000Z"
 *         isActive: true
 *         clientId: 1
 *         createdByRole: "ADMIN"
 *         createdById: "user-uuid"
 *         createdBy: "Admin User"
 *         createdAt: "2025-01-01T00:00:00.000Z"
 *         updateBy: "Admin User"
 *         updateAt: "2025-06-01T00:00:00.000Z"
 *
 *     VendorEquipmentCreate:
 *       type: object
 *       properties:
 *         vendorId:
 *           type: string
 *         equipmentName:
 *           type: string
 *         equipmentType:
 *           type: string
 *         make:
 *           type: string
 *           nullable: true
 *         model:
 *           type: string
 *           nullable: true
 *         serialNumber:
 *           type: string
 *           nullable: true
 *         purchaseDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         amcUpto:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         isActive:
 *           type: boolean
 *       example:
 *         vendorId: "vendor-uuid"
 *         equipmentName: "Excavator"
 *         equipmentType: "Heavy"
 *         make: "CAT"
 *         model: "320D"
 *         serialNumber: "SN123456"
 *         purchaseDate: "2025-01-01T00:00:00.000Z"
 *         amcUpto: "2026-01-01T00:00:00.000Z"
 *         isActive: true
 *
 *     VendorEquipmentUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/VendorEquipmentCreate'
 */

/**
 * @swagger
 * tags:
 *   - name: Vendor Equipment
 *     description: Vendor Equipment management APIs
 */

/**
 * @swagger
 * paths:
 *   /vendorEquipment/search-vendorEquipment:
 *     post:
 *       summary: Get all vendor equipment
 *       tags: [Vendor Equipment]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     equipmentName: "Excavator"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of vendor equipment
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/VendorEquipment'
 *         401:
 *           description: Unauthorized
 *
 *   /vendorEquipment/details-vendorEquipment/{id}:
 *     post:
 *       summary: Get vendor equipment by ID
 *       tags: [Vendor Equipment]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vendor Equipment ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: Vendor equipment details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VendorEquipment'
 *         401:
 *           description: Unauthorized
 *
 *   /vendorEquipment/add-vendorEquipment:
 *     post:
 *       summary: Add a new vendor equipment
 *       tags: [Vendor Equipment]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VendorEquipmentCreate'
 *       responses:
 *         201:
 *           description: Vendor equipment created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VendorEquipment'
 *         401:
 *           description: Unauthorized
 *
 *   /vendorEquipment/update-vendorEquipment/{id}:
 *     put:
 *       summary: Update vendor equipment by ID
 *       tags: [Vendor Equipment]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vendor Equipment ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VendorEquipmentUpdate'
 *       responses:
 *         200:
 *           description: Vendor equipment updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VendorEquipment'
 *         401:
 *           description: Unauthorized
 *
 *   /vendorEquipment/delete-vendorEquipment/{id}:
 *     delete:
 *       summary: Delete vendor equipment by ID
 *       tags: [Vendor Equipment]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vendor Equipment ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Vendor equipment deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Vendor equipment deleted
 *         401:
 *           description: Unauthorized
 */

async function getEffectiveVendorId(user) {
    if (!user) return null;
    if (user.vendorId) return user.vendorId;

    if (Array.isArray(user.userVendor) && user.userVendor.length > 0) {
        const vId = user.userVendor[0]?.vendorId;
        if (vId) return vId;
    }

    if (user.vendorTeamId) {
        const team = await prisma.MST_ACT_Vendor_Team.findUnique({
            where: { id: user.vendorTeamId },
            select: { vendorId: true }
        });
        if (team?.vendorId) return team.vendorId;
    }

    if (user.id) {
        const dbUser = await prisma.MST_ADM_User.findUnique({
            where: { id: user.id },
            select: {
                vendorId: true,
                vendorTeam: { select: { vendorId: true } },
                userVendor: { select: { vendorId: true } }
            }
        });
        if (dbUser) {
            return dbUser.vendorId || dbUser.userVendor?.[0]?.vendorId || dbUser.vendorTeam?.vendorId || null;
        }
    }

    return null;
}

router.all('*', authService.validate);

router.post('/search-vendorEquipment', async (req, res, next) => {
	try {
		req.body.clientId = req.user.clientId;
		const isAdmin = req.user?.isAdmin === true;
		if (!isAdmin) {
			const vendorId = await getEffectiveVendorId(req.user);
			if (vendorId) {
				if (!req.body.filters) req.body.filters = {};
				req.body.filters.vendorId = vendorId;
			}
		}
		return requestHandler(fetchAllData)(req, res, next);
	} catch (err) {
		next(err);
	}
});

const handleVendorEquipmentDetails = async (req) => {
    req.body.clientId = req.user.clientId;
    const isAdmin = req.user?.isAdmin === true;
	if (!isAdmin) {
		const vendorId = await getEffectiveVendorId(req.user);
		if (vendorId) {
			if (!req.body.filters) req.body.filters = {};
			req.body.filters.vendorId = vendorId;
		}
	}
	const result = await fetchById(req, req.params.id);
	const record = result?.data?.data;
	if (!isAdmin && record) {
		const vendorId = await getEffectiveVendorId(req.user);
		if (vendorId && record.vendorId && record.vendorId !== vendorId) {
			throw AppError.notFound("Vendor equipment not found");
		}
	}
	return result;
};

router.post('/details-vendorEquipment/:id', requestHandler(handleVendorEquipmentDetails));

router.post('/add-vendorEquipment', requestHandler(async (req) => {
    const { body }     = req;
    body.createdBy     = req.user.name;
    body.clientId      = req.user.clientId;
    body.createdByRole = req.user.role;
    body.createdById   = req.user.id;
    return vendorEquipmentService.addVendorEquipment(body);
}));

router.put('/update-vendorEquipment/:id', requestHandler(async (req) => {
    const { body }     = req;
    const id           = req.params.id;
    body.updateBy      = req.user.name;
    body.clientId      = req.user.clientId;
    body.updateAt      = new Date();
    return vendorEquipmentService.updateVendorEquipment(body,id);
}));

router.delete('/delete-vendorEquipment/:id?', requestHandler(deleteData));

module.exports = router;

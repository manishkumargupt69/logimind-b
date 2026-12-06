const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const vendorMasterService = require("./vendor.service");
const AppError = require('../../../../shared/errors/AppError');
const { mapAttachmentsWithSignedUrl } = require("../../../../shared/files/signedUrlResolver");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const { normalizeFilesMeta } = require("../../../../shared/files/fileAttachmentService");
const logger = require('../../../../shared/logging/winstonLogger')('[VendorController]');
const {
    validateAddVendorPayload,
    validateUpdateVendorPayload,
    validateVendorActiveStatusPayload,
} = require("./vendor.validator");

const {fetchAllData,fetchById,deleteData} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_ACT_Vendor' })

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     VendorBranches:
 *       type: object
 *       properties:
 *         branchName:
 *           type: string
 *         address:
 *           type: string
 *         contactPerson:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         gstin:
 *           type: string
 *         gstVerified:
 *           type: boolean
 *       example:
 *         branchName: "Bengaluru Branch"
 *         address: "789, MG Road, Bengaluru"
 *         contactPerson: "Ravi Kumar"
 *         email: "ravikumar123@gmail.com"
 *         mobile: "9988776655"
 *         gstin: "29ABCDE1234F1Z7"
 *         gstVerified: true
 *
 *     BankDetails:
 *       type: object
 *       properties:
 *         bankName:
 *           type: string
 *         bankCodeId:
 *           type: string
 *         accountNumber:
 *           type: string
 *         ifscCode:
 *           type: string
 *         branchName:
 *           type: string
 *       example:
 *         bankName: "ICICI Bank"
 *         bankCodeId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         accountNumber: "1122334455"
 *         ifscCode: "ICIC0001234"
 *         branchName: "Koramangala Branch"
 *
 *     VendorMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         vendorCode:
 *           type: string
 *           description: System generated unique vendor code
 *         name:
 *           type: string
 *         vendorTypeId:
 *           type: string
 *           description: QuickCode for vendor type (Transporter, Market Vehicle, etc.)
 *         vendorStatusId:
 *           type: string
 *           description: QuickCode for vendor status (Active, Inactive, etc.)
 *         contactPerson:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         associatedBranch:
 *           type: array
 *           description: Multiple branch ids selected from branch master
 *           items:
 *             type: string
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         city:
 *           type: string
 *         state:
 *           type: string
 *         postalCode:
 *           type: string
 *         country:
 *           type: string
 *         vendorRatingId:
 *           type: string
 *           description: QuickCode for vendor rating (A, B, C, etc.)
 *         gstin:
 *           type: string
 *         gstVerified:
 *           type: boolean
 *         panNumber:
 *           type: string
 *         panHolderName:
 *           type: string
 *         panVerified:
 *           type: boolean
 *         tanNumber:
 *           type: string
 *         tdsStatus:
 *           type: boolean
 *         aadharPanLinked:
 *           type: boolean
 *         bankCodeId:
 *           type: string
 *           description: QuickCode for bank code
 *         bankName:
 *           type: string
 *         accountNumber:
 *           type: string
 *         ifscCode:
 *           type: string
 *         bankBranchName:
 *           type: string
 *         numberOfVehicles:
 *           type: integer
 *           description: Applicable if vendorType is Market Vehicle
 *         tdsExempted:
 *           type: boolean
 *         tdsCategory:
 *           type: string
 *         tdsRate:
 *           type: number
 *         tdsPercentage:
 *           type: number
 *         createdAt:
 *           type: string
 *           format: date-time
 *         createdBy:
 *           type: string
 *         updatedAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *         vendorBranches:
 *           type: array
 *           items:
 *           $ref: '#/components/schemas/VendorBranches'
 *         bankDetails:
 *           type: array
 *           items:
 *           $ref: '#/components/schemas/BankDetails'
 *       example:
 *         vendorCode: "VND001"
 *         name: "ABC Transporters"
 *         vendorStatusId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         contactPerson: "Rajesh Kumar"
 *         email: "rajesh@abc.com"
 *         mobile: "9876543210"
 *         associatedBranch: ["b1c2d3e4-5678-1234-9876-abcdef123456"]
 *         address1: "Plot 123"
 *         address2: "Industrial Area"
 *         cityId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         stateId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         postalCodeId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         countryId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         vendorRatingId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         gstNo: "27ABCDE1234F1Z5"
 *         gstVerified: true
 *         panNo: "ABCDE1234F"
 *         panHolderName: "Rajesh Kumar"
 *         panVerified: true
 *         tanNo: "MUMA12345B"
 *         tdsStatus: true
 *         aadharPanLinked: true
 *         numberOfVehicles: 10
 *         tdsExempted: false
 *         tdsCategory: "Transport"
 *         tdsRate: 1.0
 *         tdsPercentage: 1.0
 *     VendorMasterCreate:
 *       type: object
 *       required:
 *         - name
 *         - vendorTypeId
 *         - vendorStatusId
 *         - contactPerson
 *         - email
 *         - mobile
 *         - address1
 *         - city
 *         - state
 *         - postalCode
 *         - country
 *         - vendorRatingId
 *         - gstin
 *         - panNumber
 *         - bankName
 *         - accountNumber
 *         - ifscCode
 *       properties:
 *         name:
 *           type: string
 *         vendorTypeId:
 *           type: string
 *         vendorStatusId:
 *           type: string
 *         contactPerson:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         address1:
 *           type: string
 *         city:
 *           type: string
 *         state:
 *           type: string
 *         postalCode:
 *           type: string
 *         country:
 *           type: string
 *         gstin:
 *           type: string
 *         panNumber:
 *           type: string
 *         bankName:
 *           type: string
 *         accountNumber:
 *           type: string
 *         ifscCode:
 *           type: string
 *         vendorBranches:
 *           type: array
 *           items:
 *           $ref: '#/components/schemas/VendorBranches'
 *         bankDetails:
 *           type: array
 *           items:
 *           $ref: '#/components/schemas/BankDetails'
 *       example:
 *         name: "XYZ Logistics"
 *         vendorStatusId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         contactPerson: "Amit Shah"
 *         email: "amit@xyz.com"
 *         mobile: "9123456780"
 *         address1: "456, Business Park"
 *         cityId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         stateId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         postalCodeId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         countryId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         vendorRatingId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         gstNo: "29ABCDE1234F1Z7"
 *         panNo: "ABCDE1234F"
 *         tanNo: "MUMA12345B"
 *         numberOfVehicles: 5
 *         tdsStatus: true
 *         aadharPanLinked: true
 *         tdsExempted: false
 *         tdsPercentage: 2.0
 *         vendorTypes: ["a1b2c3d4-e5f6-7890-abcd-ef1234567890" , "b1c2d3e4-f5g6-8901-abcd-ef1234567890"]
 *         vendorBranches:
 *                 - branchName: "Bengaluru Branch"
 *                   contactPerson: "Ravi Kumar"
 *                   email: "ravikumar123@gmail.com"
 *                   mobile: "9988776655"
 *                   gstNo: "29ABCDE1234F1Z7"
 *                   gstVerified: true
 *         bankDetails:
 *                - bankNameId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                  accountNumber: "1122334455"
 *                  ifscCode: "ICIC0001234"
 *                  branchName: "Koramangala Branch"
 * 
 *     VendorMasterUpdate:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         vendorStatusId:
 *           type: string
 *           description: QuickCode for vendor status (Active, Inactive, etc.)
 *         contactPerson:
 *           type: string
 *         email:
 *           type: string
 *         mobile:
 *           type: string
 *         associatedBranch:
 *           type: array
 *           description: Multiple branch ids selected from branch master
 *           items:
 *             type: string
 *         gstVerified:
 *           type: boolean
 *         panVerified:
 *           type: boolean
 *       example:
 *         name: "XYZ Logistics"
 *         vendorStatusId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         contactPerson: "Amit Shah"
 *         email: "amit@xyz.com"
 *         mobile: "9123456780"
 *         address1: "456, Business Park"
 *         cityId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         stateId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         postalCodeId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         countryId: "c1bf04d0-838c-498d-a28b-79b4fa266cd7"
 *         vendorRatingId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *         gstNo: "29ABCDE1234F1Z7"
 *         panNo: "ABCDE1234F"
 *         tanNo: "MUMA12345B"
 *         numberOfVehicles: 5
 *         tdsStatus: true
 *         aadharPanLinked: true
 *         tdsExempted: false
 *         tdsPercentage: 2.0
 *         vendorTypes: ["a1b2c3d4-e5f6-7890-abcd-ef1234567890" , "b1c2d3e4-f5g6-8901-abcd-ef1234567890"]
 *         vendorBranches:
 *                 - branchName: "Bengaluru Branch"
 *                   contactPerson: "Ravi Kumar"
 *                   email: "ravikumar123@gmail.com"
 *                   mobile: "9988776655"
 *                   gstNo: "29ABCDE1234F1Z7"
 *                   gstVerified: true
 *         bankDetails:
 *                - bankNameId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                  accountNumber: "1122334455"
 *                  ifscCode: "ICIC0001234"
 *                  branchName: "Koramangala Branch"
 *
 *     VendorActiveInactiveRequest:
 *       type: object
 *       required:
 *         - isActive
 *       properties:
 *         isActive:
 *           type: boolean
 *           description: New active status for the vendor (true = activate, false = deactivate)
 *         reason:
 *           type: string
 *           description: Reason for status change
 *         remark:
 *           type: string
 *           description: Optional remark
 *       example:
 *         isActive: false
 *         reason: "Contract expired"
 *         remark: "Deactivated by admin"
 *
 *     VendorActiveInactiveHistorySearch:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           default: 1
 *           example: 1
 *         limit:
 *           type: integer
 *           default: 50
 *           example: 50
 */

/**
 * @swagger
 * tags:
 *   name: VendorMaster
 *   description: Vendor management
 */

/**
 * @swagger
 * paths:
 *   /vendor/search-vendor:
 *     post:
 *       summary: Get all vendors
 *       tags: [VendorMaster]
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
 *                   additionalProperties: true
 *                   example:
 *                     vendorName: "Logistics"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     gstVerified: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     branches: true
 *                     documents: true
 *                     ledgers: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     vendorName: true
 *                     gstin: true
 *       responses:
 *         200:
 *           description: List of vendors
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
 *                       $ref: '#/components/schemas/VendorMaster'
 *
 *   /vendor/details-vendor/{id}:
 *     post:
 *       summary: Get vendor by ID
 *       tags: [VendorMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Vendor details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/VendorMaster'
 *
 *   /vendor/add-vendor:
 *     post:
 *       summary: Add a new vendor
 *       tags: [VendorMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified VendorMasterCreate object
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include a uniqueId matching the order of uploaded files.
 *                   example: '[{"uniqueId":"DOC001","documentType":"GST","documentNumber":"29ABCDE1234F1Z7","description":"GST Certificate"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: Actual file uploads. Order must match filesMeta array.
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VendorMasterCreate'
 *       responses:
 *         201:
 *           description: Vendor created successfully
 *
 *   /vendor/update-vendor/{id}:
 *     put:
 *       summary: Update a vendor by ID
 *       tags: [VendorMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           multipart/form-data:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: string
 *                   description: JSON stringified VendorMasterUpdate object
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include a uniqueId matching the order of uploaded files.
 *                   example: '[{"uniqueId":"DOC001","documentType":"GST","documentNumber":"29ABCDE1234F1Z7","description":"GST Certificate"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: Actual file uploads. Order must match filesMeta array.
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VendorMasterUpdate'
 *       responses:
 *         200:
 *           description: Vendor updated successfully
 *
 *   /vendor/delete-vendor/{id}:
 *     delete:
 *       summary: Delete a vendor by ID
 *       tags: [VendorMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Vendor deleted successfully
 * 
 *   /vendor/delete-vendorTeam/{id}:
 *     delete:
 *       summary: Delete vendor team member by ID
 *       tags: [VendorMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Vendor Team ID
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Vendor team member deleted successfully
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
 *                     example: Vendor team member deleted
 *         401:
 *           description: Unauthorized
 *
 *   /vendor/active-inactive-vendor/{id}:
 *     put:
 *       summary: Activate or deactivate a vendor
 *       tags: [VendorMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VendorActiveInactiveRequest'
 *       responses:
 *         200:
 *           description: Vendor active status updated successfully
 *         400:
 *           description: Bad request
 *         404:
 *           description: Vendor not found
 *
 *   /vendor/active-inactive-history/{id}:
 *     post:
 *       summary: Get vendor active/inactive history
 *       tags: [VendorMaster]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/VendorActiveInactiveHistorySearch'
 *       responses:
 *         200:
 *           description: Vendor active/inactive history loaded successfully
 *         404:
 *           description: Vendor not found
 */

router.all('*', authService.validate);

router.post('/search-vendor', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-vendor/:id',(req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    // Custom handler to add signed URLs to documents inside each vendor team member
    requestHandler(async (req, res) => {
        const { id } = req.params;
        const vendor = await fetchById(req, id);
        if (!vendor) {
            throw AppError.notFound('Vendor not found');
        }
        try {
            if (vendor.data && vendor.data.data) {
                if (Array.isArray(vendor.data.data.documents)) {
                    vendor.data.data.documents = await mapAttachmentsWithSignedUrl(vendor.data.data.documents);
                }
                if (Array.isArray(vendor.data.data.vendorTeams)) {
                    await Promise.all(
                        vendor.data.data.vendorTeams.map(async (teamMember) => {
                            if (Array.isArray(teamMember.documents)) {
                                teamMember.documents = await mapAttachmentsWithSignedUrl(teamMember.documents);
                            }
                        })
                    );
                }
            }
            return vendor;
        } catch (error) {
            logger.error(`Error processing vendor documents: ${error.message}`);
            throw AppError.internal('Error processing vendor documents', { cause: error });
        }
    })(req, res, next);
});

function parseVendorBody(req) {
    if (req.body?.data) {
        if (typeof req.body.data === "string") {
            try {
                return JSON.parse(req.body.data);
            } catch (err) {
                throw AppError.badRequest("data must be valid JSON");
            }
        }
        if (typeof req.body.data === "object" && !Array.isArray(req.body.data)) {
            return req.body.data;
        }
    }
    return req.body || {};
}

router.post('/add-vendor', uploadDocument.array("files"), requestHandler(async (req, res) => {
        const body = parseVendorBody(req);
        validateAddVendorPayload(body);
        const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
        body.createdBy = req.user.name;
        body.companyId = req.headers['company'];
        body.branchId = req.headers['branch'];
        body.createdByRole = req.user.role;
        body.clientId = req.user.clientId;
        body.createdById = req.user.id;
        body.contextUser = req.user;
        return vendorMasterService.addVendor(body, documentsMeta, req.files || []);
}));

router.put('/update-vendor/:id', uploadDocument.array("files"), requestHandler(async (req) => {
        const {id} = req.params;
        const body = parseVendorBody(req);
        validateUpdateVendorPayload(body);
        const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
        body.companyId = req.headers['company'];
        body.branchId = req.headers['branch'];
        body.updateAt = new Date();
        body.updateBy = req.user.name;
        body.clientId = req.user.clientId;
        body.contextUser = req.user;
        return vendorMasterService.updateVendor(body, id, documentsMeta, req.files || []);
}));

router.delete('/delete-vendor/:id?', requestHandler(deleteData));

const isPrivilegedUser = (user) => {
    const roleName = String(user?.role || '').trim().toLowerCase();
    return Boolean(user?.isSuperAdmin || user?.isAdmin || roleName === 'super admin' || roleName === 'client admin');
};

router.put('/active-inactive-vendor/:id', requestHandler(async (req) => {
    const { id } = req.params;
    const { body, user } = req;

    validateVendorActiveStatusPayload(body);

    if (!isPrivilegedUser(user)) {
        throw AppError.forbidden('You are not authorized to change vendor active status');
    }

    const companyId = req.headers['company'];
    const updatedVendor = await vendorMasterService.setVendorActiveStatus(id, body.isActive, user, {
        reason: body.reason,
        remark: body.remark,
        companyId,
    });

    return {
        message: `Vendor ${body.isActive ? 'activated' : 'deactivated'} successfully`,
        data: updatedVendor,
    };
}));

router.post('/active-inactive-history/:id', requestHandler(async (req) => {
    return vendorMasterService.getVendorActiveInactiveHistory(req.params.id, req.body || {}, req.user);
}));

module.exports = router;


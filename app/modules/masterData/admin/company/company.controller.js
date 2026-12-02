const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const companyService = require("./company.service");
const AppError = require('../../../../shared/errors/AppError');

const {
    fetchAllData,
    fetchById,
    deleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_ADM_Company'})

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     CompanyGSTDetail:
 *       type: object
 *       required:
 *         - address1
 *         - gstNo
 *         - stateCode
 *       properties:
 *         id:
 *           type: string
 *           description: Unique identifier for the GST detail
 *         gstNo:
 *           type: string
 *           description: GST number of the company
 *         gstType:
 *           type: string
 *           description: Type of GST (optional)
 *         gstState:
 *           type: string
 *           description: State name of GST registration (optional)
 *         gstStatus:
 *           type: string
 *           description: GST registration status (optional)
 *         gstRegistrationDate:
 *           type: string
 *           format: date-time
 *           description: Date of GST registration (optional)
 *         address1:
 *           type: string
 *           description: Primary address for GST registration
 *         address2:
 *           type: string
 *           description: Secondary address (optional)
 *         gstRate:
 *           type: string
 *           description: Applicable GST rate (optional)
 *         stateCode:
 *           type: string
 *           description: State code of GST registration
 *         companyId:
 *           type: string
 *           description: UUID of the company to which this GST detail belongs (optional)
 *       example:
 *         id: "gst-uuid-123"
 *         gstNo: "29ABCDE1234F1Z5"
 *         gstType: "Regular"
 *         gstState: "Karnataka"
 *         gstStatus: "Active"
 *         gstRegistrationDate: "2024-01-15T00:00:00Z"
 *         address1: "123 MG Road, Bangalore"
 *         address2: "Near Tech Park"
 *         gstRate: "18%"
 *         stateCode: "29"
 *         companyId: "uuid-1234"
 *
 *     Company:
 *       type: object
 *       required:
 *         - name
 *         - address1
 *         - phone
 *         - email
 *       properties:
 *         id:
 *           type: string
 *           description: Unique identifier for the company (UUID)
 *         name:
 *           type: string
 *           description: Name of the company
 *         address1:
 *           type: string
 *           description: Primary address of the company
 *         address2:
 *           type: string
 *           description: Secondary address (optional)
 *         phone:
 *           type: string
 *           description: Phone number of the company
 *         email:
 *           type: string
 *           description: Email address of the company
 *         code:
 *           type: string
 *           description: Auto-generated company code (e.g., CMP001)
 *         clientId:
 *           type: integer
 *           description: ID of the client to which the company belongs
 *         gstDetails:
 *           type: array
 *           description: List of GST registration details for the company
 *           items:
 *             $ref: '#/components/schemas/CompanyGSTDetail'
 *         createdBy:
 *           type: string
 *           description: Name of the user who created the company
 *         createdByRole:
 *           type: string
 *           description: Role of the user who created the company
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Date and time when the company was created
 *         updateBy:
 *           type: string
 *           description: Name of the user who last updated the company
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: Date and time when the company was last updated
 *       example:
 *         id: "uuid-1234"
 *         name: "Tech Innovations Pvt Ltd"
 *         address1: "123 Tech Park, Bengaluru"
 *         phone: "+91-9876543210"
 *         email: "info@techinnovations.com"
 *         code: "CMP001"
 *         clientId: 1027
 *         gstDetail:
 *             gstNo: "29ABCDE1234F1Z5"
 *             gstType: "Regular"
 *             gstState: "Karnataka"
 *             gstStatus: "Active"
 *             gstRegistrationDate: "2024-01-15T00:00:00Z"
 *             address1: "HQ, Bangalore"
 *             address2: "Phase 2"
 *             gstRate: "18%"
 *             stateCode: "29"
 *         createdBy: "admin"
 *         createdByRole: "Super Admin"
 *         createdAt: "2024-10-01T12:00:00Z"
 *         updateBy: "admin"
 *         updateAt: "2024-11-01T12:00:00Z"
 *
 *     CompanyCreate:
 *       type: object
 *       required:
 *         - name
 *         - address1
 *         - phone
 *         - email
 *       properties:
 *         name:
 *           type: string
 *           description: Name of the company
 *         address1:
 *           type: string
 *           description: Primary address of the company
 *         address2:
 *           type: string
 *           description: Secondary address (optional)
 *         phone:
 *           type: string
 *           description: Company contact number
 *         email:
 *           type: string
 *           description: Company contact email
 *         gstDetails:
 *           type: array
 *           description: List of GST registration details for the company
 *           items:
 *             $ref: '#/components/schemas/CompanyGSTDetail'
 *       example:
 *         name: "Tech Innovations Pvt Ltd"
 *         address1: "123 Tech Park, Bengaluru"
 *         phone: "+91-9876543210"
 *         email: "info@techinnovations.com"
 *         gstDetail:
 *             gstNo: "29ABCDE1234F1Z5"
 *             gstType: "Regular"
 *             gstState: "Karnataka"
 *             gstStatus: "Active"
 *             gstRegistrationDate: "2024-01-15T00:00:00Z"
 *             address1: "HQ, Bangalore"
 *             address2: "Phase 2"
 *             gstRate: "18%"
 *             stateCode: "29"
 *
 *     CompanyUpdate:
 *       type: object
 *       required:
 *         - id
 *         - name
 *         - address1
 *         - phone
 *         - email
 *       properties:
 *         id:
 *           type: string
 *           description: UUID of the company (required for update)
 *         name:
 *           type: string
 *         address1:
 *           type: string
 *         address2:
 *           type: string
 *         phone:
 *           type: string
 *         email:
 *           type: string
 *         gstDetails:
 *           type: array
 *           description: Updated list of GST registration details
 *           items:
 *             $ref: '#/components/schemas/CompanyGSTDetail'
 *       example:
 *         id: "uuid-1234"
 *         name: "Tech Innovations Pvt Ltd (Updated)"
 *         address1: "456 New Tech Park, Bengaluru"
 *         phone: "+91-9999999999"
 *         email: "info@techinnovations-updated.com"
 *         gstDetail:
 *             gstNo: "29ABCDE1234F1Z5"
 *             gstType: "Regular"
 *             gstState: "Karnataka"
 *             gstStatus: "Active"
 *             gstRegistrationDate: "2024-01-15T00:00:00Z"
 *             address1: "HQ, Bangalore"
 *             address2: "Phase 2"
 *             gstRate: "18%"
 *             stateCode: "29"
 */

/**
 * @swagger
 * tags:
 *   name: Company
 *   description: Company management
 */

/**
 * @swagger
 * paths:
 *   /company/search-company:
 *     post:
 *       summary: Get all companies
 *       tags: [Company]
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
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of companies
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/Company'
 *
 *   /company/details-company/{id}:
 *     post:
 *       summary: Get a company by ID
 *       tags: [Company]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the company to fetch
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Company details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Company'
 *
 *   /company/add-company:
 *     post:
 *       summary: Add a new company
 *       tags: [Company]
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
 *               $ref: '#/components/schemas/CompanyCreate'
 *       responses:
 *         201:
 *           description: Company created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Company'
 *
 *   /company/update-company/{id}:
 *     put:
 *       summary: Update a company by ID
 *       tags: [Company]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the company to update
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CompanyUpdate'
 *       responses:
 *         200:
 *           description: Company updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/Company'
 *
 *   /company/delete-company/{id}:
 *     delete:
 *       summary: Delete a company by ID
 *       tags: [Company]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: ID of the company to delete
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Company successfully deleted
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: object
 *                     $ref: '#/components/schemas/Company'
 */

router.all('*',authService.validate);

router.post('/search-company', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-company/:id' , (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-company', requestHandler(async (req) => {
    if (req.user?.role !== 'Client Admin' || req.user?.isAdmin !== true) {
        throw AppError.forbidden('Only Client Admin with isAdmin=true can create company');
    }
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return companyService.addCompany(body)
}));

router.put('/update-company/:id',  requestHandler(async (req) => {
    if (req.user?.role !== 'Client Admin' || req.user?.isAdmin !== true) {
        throw AppError.forbidden('Only Client Admin with isAdmin=true can update company');
    }
    const {body} = req;
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return companyService.updateCompany(body, req.params.id)
}));

router.delete('/delete-company/:id?',requestHandler(deleteData));

module.exports = router;


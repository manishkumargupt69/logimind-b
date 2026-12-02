const router = require("express").Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require('../../../../auth/auth.service');
const driverService = require("./driver.service");
const { uploadDocument } = require("../../../../shared/files/multerUploader");
const { normalizeFilesMeta } = require("../../../../shared/files/fileAttachmentService");
const { parseContractBody } = require("../../creditControl/contract/contract.validator");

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
 *     DriverMaster:
 *       type: object
 *       required:
 *         - name
 *         - licenseNumber
 *         - licenseTypeId
 *         - licenseValidTill
 *         - dateOfBirth
 *         - mobile
 *         - employmentTypeId
 *         - statusId
 *         - assignedVehicleId
 *         - photoUrl
 *       properties:
 *         id:
 *           type: string
 *         name:
 *           type: string
 *         licenseNumber:
 *           type: string
 *         licenseTypeId:
 *           type: string
 *         licenseValidTill:
 *           type: date-time
 *         licenseIssueDate:
 *           type: date-time
 *         licenseAuthority:
 *           type: string
 *         licenseAddress:
 *           type: string
 *         licenseVerified:
 *           type: boolean
 *         dateOfBirth:
 *           type: date-time
 *         mobile:
 *           type: string
 *         alternateContact1:
 *           type: string
 *         alternateContact2:
 *           type: string
 *         tempAddressLine1:
 *           type: string
 *         tempAddressLine2:
 *           type: string
 *         tempcity:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/City'
 *         tempdistrict:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/District'
 *         tempstate:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/State'
 *         temppincode:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PostalCode'
 *         tempcountry:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Country'
 *         permAddressLine1:
 *           type: string
 *         permAddressLine2:
 *           type: string
 *         permCity:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/City'
 *         permDistrict:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/District'
 *         permState:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/State'
 *         permPincode:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Pincode'
 *         permCountry:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Country'
 *         reference1Name:
 *           type: string
 *         reference1Relation:
 *           type: string
 *         reference1Address:
 *           type: string
 *         reference1Contact:
 *           type: string
 *         reference1EmpCode:
 *           type: string
 *         reference2Name:
 *           type: string
 *         reference2Relation:
 *           type: string
 *         reference2Address:
 *           type: string
 *         reference2Contact:
 *           type: string
 *         reference2EmpCode:
 *           type: string
 *         guarantorName:
 *           type: string
 *         guarantorAddress:
 *           type: string
 *         guarantorContact:
 *           type: string
 *         photoIdNo:
 *           type: string
 *         addressProofNo:
 *           type: string
 *         prevCompanyName:
 *           type: string
 *         prevCompanyAddress:
 *           type: string
 *         prevCompanyContactName:
 *           type: string
 *         prevCompanyContactNumber:
 *           type: string
 *         employmentTypeId:
 *           type: string
 *         statusId:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Status'
 *         assignedVehicleId:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Vehicle'
 *         photoUrl:
 *           type: string
 *         dateOfJoining:
 *           type: string
 *           format: date-time
 *         lastStatusDate:
 *           type: string
 *           format: date-time
 *         lastWorkingDay:
 *           type: string
 *           format: date-time
 *         fatherName:
 *           type: string
 *         motherName:
 *           type: string
 *         maritalStatusId:
 *           type: string
 *         religionId:
 *           type: string
 *         currentAddress:
 *           type: string
 *         permanentAddress:
 *           type: string
 *         remarks:
 *           type: string
 *         thumbImpressionUrl:
 *           type: string
 *         driverFaceImageUrl:
 *           type: string
 *         passportNumber:
 *           type: string
 *         accountLedgerId:
 *           type: string
 *         accountNumber:
 *           type: string
 *         payCardNumber:
 *           type: string
 *         guarantorCode:
 *           type: string
 *         guarantorMobile:
 *           type: string
 *         guarantorVerificationStatus:
 *           type: string
 *         guarantorVerificationLink:
 *           type: string
 *         guarantorVideoUrl:
 *           type: string
 *         guarantorApprovedAt:
 *           type: string
 *           format: date-time
 *         guarantorRejectedAt:
 *           type: string
 *           format: date-time
 *         guarantorRemarks:
 *           type: string
 *         documentsMeta:
 *           type: object
 *         associationHistoryMeta:
 *           type: object
 *         tripsheetHistoryMeta:
 *           type: object
 *       example:
 *         name: "Ravi Kumar"
 *         licenseNumber: "DL0420198765432"
 *         licenseTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         licenseValidTill: "2027-04-15T00:00:00.000Z"
 *         licenseIssueDate: "2025-01-15T00:00:00.000Z"
 *         licenseAuthority: "DL"
 *         licenseAddress: "DL"
 *         licenseVerified: true
 *         dateOfBirth: "1985-09-20T00:00:00.000Z"
 *         mobile: "+91-9876543210"
 *         alternateContact1: "+91-9876543210"
 *         alternateContact2: "+91-9876543210"
 *         tempAddressLine1: "DL"
 *         tempAddressLine2: "DL"
 *         tempCity: "DL"
 *         tempDistrict: "DL"
 *         tempState: "DL"
 *         tempPincode: "DL"
 *         tempCountry: "DL"
 *         permAddressLine1: "DL"
 *         permAddressLine2: "DL"
 *         permCity: "DL"
 *         permDistrict: "DL"
 *         permState: "DL"
 *         permPincode: "DL"
 *         permCountry: "DL"
 *         reference1Name: "DL"
 *         reference1Relation: "DL"
 *         reference1Address: "DL"
 *         reference1Contact: "DL"
 *         reference1EmpCode: "DL"
 *         reference2Name: "DL"
 *         reference2Relation: "DL"
 *         reference2Address: "DL"
 *         reference2Contact: "DL"
 *         reference2EmpCode: "DL"
 *         guarantorName: "DL"
 *         guarantorAddress: "DL"
 *         guarantorContact: "DL"
 *         photoIdNo: "DL"
 *         addressProofNo: "DL"
 *         prevCompanyName: "DL"
 *         prevCompanyAddress: "DL"
 *         prevCompanyContactName: "DL"
 *         prevCompanyContactNumber: "DL"
 *         employmentTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         assignedVehicleId: "72ffe782-c983-44fc-9d09-c1b671f0e760"
 *         photoUrl: "https://example.com/photos/ravi_kumar.jpg"
 *         dateOfJoining: "2026-01-01T00:00:00.000Z"
 *         fatherName: "Suresh Kumar"
 *         motherName: "Meena Devi"
 *         maritalStatusId: "marital-status-id"
 *         religionId: "religion-id"
 *         currentAddress: "Current driver address"
 *         permanentAddress: "Permanent driver address"
 *         remarks: "Experienced driver"
 *         thumbImpressionUrl: "https://example.com/thumbs/ravi_kumar.jpg"
 *         driverFaceImageUrl: "https://example.com/faces/ravi_kumar.jpg"
 *         passportNumber: "P1234567"
 *         accountLedgerId: "ledger-id"
 *         accountNumber: "1234567890"
 *         payCardNumber: "PAY123"
 *         guarantorCode: "G001"
 *         guarantorMobile: "+91-9876543211"
 *         guarantorVerificationStatus: "Pending"
 *         guarantorVerificationLink: "https://example.com/verify/G001"
 *         guarantorVideoUrl: "https://example.com/videos/G001.mp4"
 *         guarantorRemarks: "Verification in progress"
 *         documentsMeta:
 *           license: "verified"
 *         associationHistoryMeta:
 *           lastVehicle: "HR55AB1234"
 *         tripsheetHistoryMeta:
 *           lastTripSheet: "TS001"
 *     DriverMasterCreate:
 *       type: object
 *       required:
 *         - name
 *         - licenseNumber
 *         - licenseTypeId
 *         - licenseValidTill
 *         - dateOfBirth
 *         - mobile
 *         - employmentTypeId
 *         - statusId
 *         - assignedVehicleId
 *         - photoUrl
 *       properties:
 *         id:
 *           type: string
 *         name:
 *           type: string
 *         licenseNumber:
 *           type: string
 *         licenseTypeId:
 *           type: string
 *         licenseValidTill:
 *           type: date-time
 *         licenseIssueDate:
 *           type: date-time
 *         licenseAuthority:
 *           type: string
 *         licenseAddress:
 *           type: string
 *         licenseVerified:
 *           type: boolean
 *         dateOfBirth:
 *           type: date-time
 *         mobile:
 *           type: string
 *         alternateContact1:
 *           type: string
 *         alternateContact2:
 *           type: string
 *         tempAddressLine1:
 *           type: string
 *         tempAddressLine2:
 *           type: string
 *         tempCityId:
 *           type: string
 *         tempDistrictId:
 *           type: string
 *         tempStateId:
 *           type: string
 *         tempPincode:
 *           type: string
 *         tempCountry:
 *           type: string
 *         permAddressLine1:
 *           type: string
 *         permAddressLine2:
 *           type: string
 *         permCityId:
 *           type: string
 *         permDistrictId:
 *           type: string
 *         permStateId:
 *           type: string
 *         permPincode:
 *           type: string
 *         permCountry:
 *           type: string
 *         reference1Name:
 *           type: string
 *         reference1Relation:
 *           type: string
 *         reference1Address:
 *           type: string
 *         reference1Contact:
 *           type: string
 *         reference1EmpCode:
 *           type: string
 *         reference2Name:
 *           type: string
 *         reference2Relation:
 *           type: string
 *         reference2Address:
 *           type: string
 *         reference2Contact:
 *           type: string
 *         reference2EmpCode:
 *           type: string
 *         guarantorName:
 *           type: string
 *         guarantorAddress:
 *           type: string
 *         guarantorContact:
 *           type: string
 *         photoIdNo:
 *           type: string
 *         addressProofNo:
 *           type: string
 *         prevCompanyName:
 *           type: string
 *         prevCompanyAddress:
 *           type: string
 *         prevCompanyContactName:
 *           type: string
 *         prevCompanyContactNumber:
 *           type: string
 *         employmentTypeId:
 *           type: string
 *         statusId:
 *           type: string
 *         assignedVehicleId:
 *           type: string
 *         photoUrl:
 *           type: string
 *         dateOfJoining:
 *           type: string
 *           format: date-time
 *         lastStatusDate:
 *           type: string
 *           format: date-time
 *         lastWorkingDay:
 *           type: string
 *           format: date-time
 *         fatherName:
 *           type: string
 *         motherName:
 *           type: string
 *         maritalStatusId:
 *           type: string
 *         religionId:
 *           type: string
 *         currentAddress:
 *           type: string
 *         permanentAddress:
 *           type: string
 *         remarks:
 *           type: string
 *         thumbImpressionUrl:
 *           type: string
 *         driverFaceImageUrl:
 *           type: string
 *         passportNumber:
 *           type: string
 *         accountLedgerId:
 *           type: string
 *         accountNumber:
 *           type: string
 *         payCardNumber:
 *           type: string
 *         guarantorCode:
 *           type: string
 *         guarantorMobile:
 *           type: string
 *         guarantorVerificationStatus:
 *           type: string
 *         guarantorVerificationLink:
 *           type: string
 *         guarantorVideoUrl:
 *           type: string
 *         guarantorApprovedAt:
 *           type: string
 *           format: date-time
 *         guarantorRejectedAt:
 *           type: string
 *           format: date-time
 *         guarantorRemarks:
 *           type: string
 *         documentsMeta:
 *           type: object
 *         associationHistoryMeta:
 *           type: object
 *         tripsheetHistoryMeta:
 *           type: object
 *       example:
 *         name: "Ravi Kumar"
 *         licenseNumber: "DL0420198765432"
 *         licenseTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         licenseValidTill: "2027-04-15T00:00:00.000Z"
 *         licenseIssueDate: "2025-01-15T00:00:00.000Z"
 *         licenseAuthority: "DL"
 *         licenseAddress: "DL"
 *         licenseVerified: true
 *         dateOfBirth: "1985-09-20T00:00:00.000Z"
 *         mobile: "+91-9876543210"
 *         alternateContact1: "+91-9876543210"
 *         alternateContact2: "+91-9876543210"
 *         tempAddressLine1: "DL"
 *         tempAddressLine2: "DL"
 *         tempCityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         tempDistrictId: "c641a6fb-4ff0-4da7-b214-3a7e9406e84d"
 *         tempStateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         tempPincodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         tempCountryId: "b7b7b7f0-09a0-4f0c-a005-8e0315a072c9"
 *         permAddressLine1: "DL"
 *         permAddressLine2: "DL"
 *         permCityId: "7a1fae27-d624-4dc0-a72d-f2c173241ac5"
 *         permDistrictId: "2f6b201c-d04e-4aef-9efe-865c356ad8e0"
 *         permStateId: "2e9c7983-0acf-41a1-bc67-994624b1f817"
 *         permPincodeId: "e0253eb8-63c7-4731-bcb0-08e30fa452f9"
 *         permCountryId: "8bf28916-e5e6-4265-bff7-e1f42c539490"
 *         reference1Name: "DL"
 *         reference1Relation: "DL"
 *         reference1Address: "DL"
 *         reference1Contact: "DL"
 *         reference1EmpCode: "DL"
 *         reference2Name: "DL"
 *         reference2Relation: "DL"
 *         reference2Address: "DL"
 *         reference2Contact: "DL"
 *         reference2EmpCode: "DL"
 *         guarantorName: "DL"
 *         guarantorAddress: "DL"
 *         guarantorContact: "DL"
 *         photoIdNo: "DL"
 *         addressProofNo: "DL"
 *         prevCompanyName: "DL"
 *         prevCompanyAddress: "DL"
 *         prevCompanyContactName: "DL"
 *         prevCompanyContactNumber: "DL"
 *         employmentTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         assignedVehicleId: "72ffe782-c983-44fc-9d09-c1b671f0e760"
 *         photoUrl: "https://example.com/photos/ravi_kumar.jpg"
 *         dateOfJoining: "2026-01-01T00:00:00.000Z"
 *         fatherName: "Suresh Kumar"
 *         motherName: "Meena Devi"
 *         maritalStatusId: "marital-status-id"
 *         religionId: "religion-id"
 *         currentAddress: "Current driver address"
 *         permanentAddress: "Permanent driver address"
 *         remarks: "Experienced driver"
 *         thumbImpressionUrl: "https://example.com/thumbs/ravi_kumar.jpg"
 *         driverFaceImageUrl: "https://example.com/faces/ravi_kumar.jpg"
 *         passportNumber: "P1234567"
 *         accountLedgerId: "ledger-id"
 *         accountNumber: "1234567890"
 *         payCardNumber: "PAY123"
 *         guarantorCode: "G001"
 *         guarantorMobile: "+91-9876543211"
 *         guarantorVerificationStatus: "Pending"
 *         guarantorVerificationLink: "https://example.com/verify/G001"
 *         guarantorVideoUrl: "https://example.com/videos/G001.mp4"
 *         guarantorRemarks: "Verification in progress"
 *         documentsMeta:
 *           license: "verified"
 *         associationHistoryMeta:
 *           lastVehicle: "HR55AB1234"
 *         tripsheetHistoryMeta:
 *           lastTripSheet: "TS001"
 *
 *     DriverMasterUpdate:
 *       type: object
 *       required:
 *         - name
 *         - licenseNumber
 *         - licenseTypeId
 *         - licenseValidTill
 *         - dateOfBirth
 *         - mobile
 *         - address
 *         - employmentTypeId
 *         - statusId
 *         - assignedVehicleId
 *         - photoUrl
 *       properties:
 *         id:
 *           type: string
 *         name:
 *           type: string
 *         licenseNumber:
 *           type: string
 *         licenseTypeId:
 *           type: string
 *         licenseValidTill:
 *           type: date-time
 *         licenseIssueDate:
 *           type: date-time
 *         licenseAuthority:
 *           type: string
 *         licenseAddress:
 *           type: string
 *         licenseVerified:
 *           type: boolean
 *         dateOfBirth:
 *           type: date-time
 *         mobile:
 *           type: string
 *         alternateContact1:
 *           type: string
 *         alternateContact2:
 *           type: string
 *         tempAddressLine1:
 *           type: string
 *         tempAddressLine2:
 *           type: string
 *         tempCityId:
 *           type: string
 *         tempDistrictId:
 *           type: string
 *         tempStateId:
 *           type: string
 *         tempPincodeId:
 *           type: string
 *         tempCountryId:
 *           type: string
 *         permAddressLine1:
 *           type: string
 *         permAddressLine2:
 *           type: string
 *         permCityId:
 *           type: string
 *         permDistrictId:
 *           type: string
 *         permStateId:
 *           type: string
 *         permPincodeId:
 *           type: string
 *         permCountryId:
 *           type: string
 *         reference1Name:
 *           type: string
 *         reference1Relation:
 *           type: string
 *         reference1Address:
 *           type: string
 *         reference1Contact:
 *           type: string
 *         reference1EmpCode:
 *           type: string
 *         reference2Name:
 *           type: string
 *         reference2Relation:
 *           type: string
 *         reference2Address:
 *           type: string
 *         reference2Contact:
 *           type: string
 *         reference2EmpCode:
 *           type: string
 *         guarantorName:
 *           type: string
 *         guarantorAddress:
 *           type: string
 *         guarantorContact:
 *           type: string
 *         photoIdNo:
 *           type: string
 *         addressProofNo:
 *           type: string
 *         prevCompanyName:
 *           type: string
 *         prevCompanyAddress:
 *           type: string
 *         prevCompanyContactName:
 *           type: string
 *         prevCompanyContactNumber:
 *           type: string
 *         employmentTypeId:
 *           type: string
 *         statusId:
 *           type: string
 *         assignedVehicleId:
 *           type: string
 *         photoUrl:
 *           type: string
 *         dateOfJoining:
 *           type: string
 *           format: date-time
 *         lastStatusDate:
 *           type: string
 *           format: date-time
 *         lastWorkingDay:
 *           type: string
 *           format: date-time
 *         fatherName:
 *           type: string
 *         motherName:
 *           type: string
 *         maritalStatusId:
 *           type: string
 *         religionId:
 *           type: string
 *         currentAddress:
 *           type: string
 *         permanentAddress:
 *           type: string
 *         remarks:
 *           type: string
 *         thumbImpressionUrl:
 *           type: string
 *         driverFaceImageUrl:
 *           type: string
 *         passportNumber:
 *           type: string
 *         accountLedgerId:
 *           type: string
 *         accountNumber:
 *           type: string
 *         payCardNumber:
 *           type: string
 *         guarantorCode:
 *           type: string
 *         guarantorMobile:
 *           type: string
 *         guarantorVerificationStatus:
 *           type: string
 *         guarantorVerificationLink:
 *           type: string
 *         guarantorVideoUrl:
 *           type: string
 *         guarantorApprovedAt:
 *           type: string
 *           format: date-time
 *         guarantorRejectedAt:
 *           type: string
 *           format: date-time
 *         guarantorRemarks:
 *           type: string
 *         documentsMeta:
 *           type: object
 *         associationHistoryMeta:
 *           type: object
 *         tripsheetHistoryMeta:
 *           type: object
 *       example:
 *         name: "Ravi Kumar"
 *         licenseNumber: "DL0420198765432"
 *         licenseTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         licenseValidTill: "2027-04-15T00:00:00.000Z"
 *         licenseIssueDate: "2025-01-15T00:00:00.000Z"
 *         licenseAuthority: "DL"
 *         licenseAddress: "DL"
 *         licenseVerified: true
 *         dateOfBirth: "1985-09-20T00:00:00.000Z"
 *         mobile: "+91-9876543210"
 *         alternateContact1: "+91-9876543210"
 *         alternateContact2: "+91-9876543210"
 *         tempAddressLine1: "DL"
 *         tempAddressLine2: "DL"
 *         tempCityId: "f7837004-785e-4f6a-bd37-e9ea7d89fd8d"
 *         tempDistrictId: "c641a6fb-4ff0-4da7-b214-3a7e9406e84d"
 *         tempStateId: "9f312535-0c8c-47d0-87d4-bb9b47b9e72b"
 *         tempPincodeId: "c90d2dc0-2a5b-48ae-93f6-9a438502aca0"
 *         tempCountryId: "b7b7b7f0-09a0-4f0c-a005-8e0315a072c9"
 *         permAddressLine1: "DL"
 *         permAddressLine2: "DL"
 *         permCityId: "7a1fae27-d624-4dc0-a72d-f2c173241ac5"
 *         permDistrictId: "2f6b201c-d04e-4aef-9efe-865c356ad8e0"
 *         permStateId: "2e9c7983-0acf-41a1-bc67-994624b1f817"
 *         permPincodeId: "e0253eb8-63c7-4731-bcb0-08e30fa452f9"
 *         permCountryId: "8bf28916-e5e6-4265-bff7-e1f42c539490"
 *         reference1Name: "DL"
 *         reference1Relation: "DL"
 *         reference1Address: "DL"
 *         reference1Contact: "DL"
 *         reference1EmpCode: "DL"
 *         reference2Name: "DL"
 *         reference2Relation: "DL"
 *         reference2Address: "DL"
 *         reference2Contact: "DL"
 *         reference2EmpCode: "DL"
 *         guarantorName: "DL"
 *         guarantorAddress: "DL"
 *         guarantorContact: "DL"
 *         photoIdNo: "DL"
 *         addressProofNo: "DL"
 *         prevCompanyName: "DL"
 *         prevCompanyAddress: "DL"
 *         prevCompanyContactName: "DL"
 *         prevCompanyContactNumber: "DL"
 *         employmentTypeId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         assignedVehicleId: "72ffe782-c983-44fc-9d09-c1b671f0e760"
 *         photoUrl: "https://example.com/photos/ravi_kumar.jpg"
 *         dateOfJoining: "2026-01-01T00:00:00.000Z"
 *         fatherName: "Suresh Kumar"
 *         motherName: "Meena Devi"
 *         maritalStatusId: "marital-status-id"
 *         religionId: "religion-id"
 *         currentAddress: "Current driver address"
 *         permanentAddress: "Permanent driver address"
 *         remarks: "Experienced driver"
 *         thumbImpressionUrl: "https://example.com/thumbs/ravi_kumar.jpg"
 *         driverFaceImageUrl: "https://example.com/faces/ravi_kumar.jpg"
 *         passportNumber: "P1234567"
 *         accountLedgerId: "ledger-id"
 *         accountNumber: "1234567890"
 *         payCardNumber: "PAY123"
 *         guarantorCode: "G001"
 *         guarantorMobile: "+91-9876543211"
 *         guarantorVerificationStatus: "Pending"
 *         guarantorVerificationLink: "https://example.com/verify/G001"
 *         guarantorVideoUrl: "https://example.com/videos/G001.mp4"
 *         guarantorRemarks: "Verification in progress"
 *         documentsMeta:
 *           license: "verified"
 *         associationHistoryMeta:
 *           lastVehicle: "HR55AB1234"
 *         tripsheetHistoryMeta:
 *           lastTripSheet: "TS001"
 * /driverMaster/import-driverMaster:
 *   post:
 *     summary: Import drivers from Excel/CSV file
 *     tags: [Driver Master]
 *     security:
 *       - TokenAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Drivers imported successfully
 *       400:
 *         description: No file uploaded
 *       500:
 *         description: Import error
 */

/**
 * @swagger
 * tags:
 *   - name: Driver Master
 *     description: Driver Master management operations
 */

/**
 * @swagger
 * paths:
 *   /driverMaster/search-driverMaster:
 *     post:
 *       summary: Get all Driver Master
 *       tags: [Driver Master]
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
 *           description: List of driver Master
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
 *                       $ref: '#/components/schemas/DriverMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /driverMaster/details-driverMaster/{id}:
 *     post:
 *       summary: Get Drive rMaster by ID
 *       tags: [Driver Master]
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
 *           description: Driver Master ID
 *       responses:
 *         200:
 *           description: Driver Master details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DriverMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /driverMaster/add-driverMaster:
 *     post:
 *       summary: Add a new Driver Master
 *       tags: [Driver Master]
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
 *                   description: JSON stringified DriverMasterCreate object
 *                   example: '{"name":"Ravi Kumar","licenseNumber":"DL0420198765432","licenseTypeId":"13f0b838-9dbe-4b44-9501-5a2fdf9046ef","licenseValidTill":"2027-04-15T00:00:00.000Z","dateOfBirth":"1985-09-20T00:00:00.000Z","mobile":"+91-9876543210","employmentTypeId":"13f0b838-9dbe-4b44-9501-5a2fdf9046ef","statusId":"13f0b838-9dbe-4b44-9501-5a2fdf9046ef","assignedVehicleId":"72ffe782-c983-44fc-9d09-c1b671f0e760","photoUrl":"https://example.com/photos/ravi_kumar.jpg"}'
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include a uniqueId matching the order of uploaded files.
 *                   example: '[{"uniqueId":"DOC001","documentType":"License","documentNumber":"DL0420198765432","description":"Driving License","issueDate":"2020-01-01T00:00:00.000Z","expiryDate":"2027-04-15T00:00:00.000Z"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: Actual file uploads. Order must match filesMeta array.
 *       responses:
 *         201:
 *           description: Driver Master created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DriverMaster'
 *         401:
 *           description: Unauthorized
 *
 *   /driverMaster/update-driverMaster/{id}:
 *     put:
 *       summary: Update Driver Master by ID
 *       tags: [Driver Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Driver Master ID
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
 *                   description: JSON stringified DriverMasterUpdate object
 *                   example: '{"name":"Ravi Kumar","licenseNumber":"DL0420198765432","licenseTypeId":"13f0b838-9dbe-4b44-9501-5a2fdf9046ef","licenseValidTill":"2027-04-15T00:00:00.000Z","dateOfBirth":"1985-09-20T00:00:00.000Z","mobile":"+91-9876543210","employmentTypeId":"13f0b838-9dbe-4b44-9501-5a2fdf9046ef","statusId":"13f0b838-9dbe-4b44-9501-5a2fdf9046ef","assignedVehicleId":"72ffe782-c983-44fc-9d09-c1b671f0e760","photoUrl":"https://example.com/photos/ravi_kumar.jpg"}'
 *                 filesMeta:
 *                   type: string
 *                   description: JSON stringified array of document metadata. Each item must include a uniqueId matching the order of uploaded files.
 *                   example: '[{"uniqueId":"DOC001","documentType":"License","documentNumber":"DL0420198765432","description":"Driving License","issueDate":"2020-01-01T00:00:00.000Z","expiryDate":"2027-04-15T00:00:00.000Z"}]'
 *                 files:
 *                   type: array
 *                   items:
 *                     type: string
 *                     format: binary
 *                   description: Actual file uploads. Order must match filesMeta array.
 *       responses:
 *         200:
 *           description: Driver Master updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DriverMaster'
 *         401:
 *           description: Unauthorized
 *
 *
 *   /driverMaster/delete-driverMaster/{id}:
 *     delete:
 *       summary: Soft delete Driver Master by ID
 *       tags: [Driver Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Driver Master ID. Optional for single delete via path; for bulk delete send ids in request body.
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Single record ID. Optional when id is passed in path.
 *                 ids:
 *                   type: array
 *                   description: Multiple record IDs for bulk soft delete.
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: Driver Master successfully deleted
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DriverMaster'
 *         401:
 *           description: Unauthorized
 * /driverMaster/import-driverMaster:
 *   post:
 *     summary: Import drivers from Excel/CSV file
 *     tags: [Driver Master]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Drivers imported successfully
 *       400:
 *         description: No file uploaded
 *       500:
 *         description: Import error
 *
 *
 */


const { fetchAllData , fetchById , softDeleteData} = require("../../../../shared/helpers/masterCreator")({table: 'MST_FLT_Driver'})

router.all("*" , authService.validate);

router.post("/add-driverMaster", uploadDocument.array("files"), requestHandler(async (req) => {
    const body = parseContractBody(req.body.data);
    const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
    body.companyId = req.headers['company'];
    body.createdBy = req.user?.name || "System";
    body.clientId = req.user?.clientId ?? 1000;
    body.createdByRole = req.user?.role;
    body.createdById = req.user?.id;
    body.branchId = req.headers['branch'];
    return driverService.addDriver(body, documentsMeta, req.files || []);
}));

router.put('/update-driverMaster/:id', uploadDocument.array("files"), requestHandler(async (req) => {
    const body = parseContractBody(req.body.data);
    const documentsMeta = await normalizeFilesMeta(req.body.filesMeta);
    body.companyId = req.headers['company'];
    body.clientId = req.user?.clientId ?? 1000;
    body.updateBy = req.user?.name || "System";
    return driverService.updateDriver(body, req.params.id, documentsMeta, req.files || []);
}));


router.post('/search-driverMaster', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});


router.post('/details-driverMaster/:id',   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-driverMaster/:id?', requestHandler(softDeleteData));

module.exports = router;

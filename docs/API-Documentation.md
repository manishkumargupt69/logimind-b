# API Documentation - Jivonex Logistics Platform

## Public, AI, Face Recognition, Contract Rate, GPS Tracking, and Standard Business APIs

**Version:** 2.0  
**Updated On:** October 2026  
**Environment:** Public & Integration API  
**Base URL:** `https://dev.jivonex.com/api`  
**Tenant Company Header:** `company: Jivonex`

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Authentication & Session Management](#2-authentication--session-management)
   - 2.1 [Login](#21-login)
   - 2.2 [Logout](#22-logout)
   - 2.3 [Generate OTP](#23-generate-otp)
   - 2.4 [Verify OTP](#24-verify-otp)
   - 2.5 [Forgot Password](#25-forgot-password)
   - 2.6 [Forgot MPIN](#26-forgot-mpin)
3. [Face Recognition](#3-face-recognition)
   - 3.1 [Register Face](#31-register-face)
   - 3.2 [Re-Register Face](#32-re-register-face)
   - 3.3 [Verify Face](#33-verify-face)
   - 3.4 [Face Status](#34-face-status)
4. [Artificial Intelligence (AI) APIs](#4-artificial-intelligence-ai-apis)
   - 4.1 [Extract Tyre Number](#41-extract-tyre-number)
   - 4.2 [Detect Person With Logo and Uniform](#42-detect-person-with-logo-and-uniform)
   - 4.3 [Extract Container Number](#43-extract-container-number)
   - 4.4 [Recognize License Plate](#44-recognize-license-plate)
   - 4.5 [Loading Truck With Vehicle Plate](#45-loading-truck-with-vehicle-plate)
   - 4.6 [Check Duplicate Image](#46-check-duplicate-image)
   - 4.7 [Compare Duplicate Images](#47-compare-duplicate-images)
   - 4.8 [User Folder Duplicate Summary](#48-user-folder-duplicate-summary)
   - 4.9 [User Folder Duplicate Details](#49-user-folder-duplicate-details)
   - 4.10 [Bulk Save Folder Embeddings](#410-bulk-save-folder-embeddings)
   - 4.11 [Bulk Update Folder Image Metadata](#411-bulk-update-folder-image-metadata)
   - 4.12 [Classify Document](#412-classify-document)
   - 4.13 [Compare Document Classification](#413-compare-document-classification)
   - 4.14 [Extract Document Classification](#414-extract-document-classification)
   - 4.15 [Extract Odometer Reading](#415-extract-odometer-reading)
   - 4.16 [Extract Invoice](#416-extract-invoice)
   - 4.17 [Invoice Extraction Update (Callback)](#417-invoice-extraction-update-callback)
   - 4.18 [Extract GC Details](#418-extract-gc-details)
   - 4.19 [Extract Contract Clauses](#419-extract-contract-clauses)
   - 4.20 [Contract Clause Extraction Callback](#420-contract-clause-extraction-callback)
   - 4.21 [Optimize Route](#421-optimize-route)
   - 4.22 [Plan Nav Route](#422-plan-nav-route)
   - 4.23 [Bulk Save Voice Call Logs](#423-bulk-save-voice-call-logs)
   - 4.24 [Search Agent Audit Logs](#424-search-agent-audit-logs)
5. [Location & Distance Utilities](#5-location--distance-utilities)
   - 5.1 [Get Location Details](#51-get-location-details)
   - 5.2 [Get Distance Between Locations](#52-get-distance-between-locations)
6. [Contract Rate Calculation](#6-contract-rate-calculation)
   - 6.1 [Calculate Contract Rate](#61-calculate-contract-rate)
7. [Standard APIs (Human-Readable Master & Transactional Ingestion)](#7-standard-apis-human-readable-master--transactional-ingestion)
   - 7.1 [Add Booking](#71-add-booking)
   - 7.2 [Add GC (Goods Consignment)](#72-add-gc-goods-consignment)
   - 7.3 [Allocate Trip](#73-allocate-trip)
   - 7.4 [Add Ship Point](#74-add-ship-point)
   - 7.5 [Add Vehicle](#75-add-vehicle)
   - 7.6 [Add Driver](#76-add-driver)
   - 7.7 [Add Customer](#77-add-customer)
   - 7.8 [Add Item Master](#78-add-item-master)
   - 7.9 [Add GSRN (Goods Store Receipt Note)](#79-add-gsrn-goods-store-receipt-note)
   - 7.10 [Add ISTN (Internal Stock Transfer Note)](#710-add-istn-internal-stock-transfer-note)
   - 7.11 [Add Vendor](#711-add-vendor)
   - 7.12 [Standard API Queue & Temp Management](#712-standard-api-staging-review--resubmit-queue-management)
   - 7.13 [Add Tyre Information](#713-add-tyre-information)
8. [Third-Party & Telemetry Integrations](#8-third-party--telemetry-integrations)
   - 8.1 [Add E-Way Bill](#81-add-e-way-bill)
   - 8.2 [Live Vehicle GPS Telemetry](#82-live-vehicle-gps-telemetry)
   - 8.3 [Vehicle GPS Status](#83-vehicle-gps-status)
   - 8.4 [Vehicle GPS History Trail](#84-vehicle-gps-history-trail)
   - 8.5 [Trip GPS Tracking](#85-trip-gps-tracking)
9. [Important Architecture & Integration Notes](#9-important-architecture--integration-notes)

---

## 1. Introduction

The **Jivonex Logistics Platform** provides RESTful APIs for end-to-end transport operations, artificial intelligence workflows, biometric verification, vehicle telematics, and third-party master data synchronization.

### Common Authentication & Headers

| Header | Type | Required | Description |
|---|---|---|---|
| `Authorization` | string | Conditional | Bearer JWT token received from `/auth/login`. |
| `company` | string | Yes (where noted) | Multi-tenant company code or UUID (e.g. `Jivonex`). |
| `role` | string | Conditional | Active user Role UUID. |
| `branch` | string | Conditional | Active user Branch UUID. |
| `x-api-key` | string | Conditional | API Key assigned to external client for public/AI endpoints. |
| `authkey` | string | Conditional | Auth Key for public endpoints (such as E-Way bill ingestion). |

---

## 2. Authentication & Session Management


### 2.1 Login

**Method:** `POST`  
**Endpoint:** `/auth/login`  
**Content-Type:** `application/json`

**Description:**  
Authenticates the user and returns an access token along with user profile metadata.

**Request Body**
```json
{
  "userId": "jivonex@gmail.com",
  "password": "Password@123"
}
```

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| userId | string | Yes | Registered login email or user ID |
| password | string | Yes | Account password |

**Sample cURL**
```bash
curl -X POST "https://dev.jivonex.com/api/auth/login" \
  -H "accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"userId":"jivonex@gmail.com","password":"Password@123"}'
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "message": "Login Successfully",
    "userData": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "name": "Jivonex Admin",
      "email": "jivonex@gmail.com",
      "userId": "jivonex@gmail.com",
      "mobile": "9999999999",
      "role": "Client Admin",
      "clientId": 1024,
      "lastLogin": "2026-10-09T10:00:00.000Z"
    },
    "token": "<jwt-token>"
  }
}
```

**Error Response (401 Unauthorized)**
```json
{
  "status": "error",
  "message": "Invalid credentials"
}
```

---

### 2.2 Logout

**Method:** `POST`  
**Endpoint:** `/auth/logout`

**Headers**
```http
accept: application/json
Authorization: <token>
```

**Sample cURL**
```bash
curl -X POST "https://dev.jivonex.com/api/auth/logout" \
  -H "accept: application/json" \
  -H "Authorization: <token>"
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Logged Out"
}
```

---

### 2.3 Generate OTP

**Method:** `POST`  
**Endpoint:** `/public/otpGenerate`  
**Content-Type:** `application/json`

**Description:**  
Generates a one-time password (OTP) for password reset or MPIN reset via SMS and WhatsApp. Rate-limited to 3 requests per 30 minutes.

**Request Body**
```json
{
  "mobile": "9876543210",
  "purpose": "FORGOT_MPIN"
}
```

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| mobile | string | Yes | Registered mobile number |
| purpose | string | Yes | Allowed values: `FORGOT_PASSWORD`, `FORGOT_MPIN` |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "message": "Otp Generated successfully",
    "otpExpiry": "2026-10-09T10:30:00.000Z",
    "purpose": "FORGOT_MPIN"
  }
}
```

---

### 2.4 Verify OTP

**Method:** `POST`  
**Endpoint:** `/public/verify-otp`  
**Content-Type:** `application/json`

**Request Body**
```json
{
  "mobile": "9876543210",
  "otp": "123456",
  "purpose": "FORGOT_MPIN"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "OTP verified successfully"
}
```

---

### 2.5 Forgot Password

**Method:** `POST`  
**Endpoint:** `/public/forgot-password`  
**Content-Type:** `application/json`

**Request Body**
```json
{
  "mobile": "9876543210",
  "newPassword": "NewSecurePassword@123",
  "otp": "123456"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Password updated successfully"
}
```

---

### 2.6 Forgot MPIN

**Method:** `POST`  
**Endpoint:** `/public/forgot-mpin`  
**Content-Type:** `application/json`

**Request Body**
```json
{
  "mobile": "9876543210",
  "newMpin": "1234",
  "otp": "123456"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "MPIN updated successfully"
}
```

---

## 3. Face Recognition

**Common Headers**
```http
accept: application/json
Authorization: <token>
```

### 3.1 Register Face

**Method:** `POST`  
**Endpoint:** `/face/register`  
**Content-Type:** `multipart/form-data`

**Description:**  
Registers a face for an entity using three mandatory images: `front`, `left`, and `right`. Employs vector embeddings and checks against existing registrations to prevent duplicate onboarding across the tenant.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| entityId | string | Yes | Unique entity ID |
| entityType | string | Yes | Allowed values: `DRIVER`, `VENDOR`, `EMPLOYEE` |
| name | string | Yes | Entity full name |
| code | string | Yes | Entity code (e.g. `DRV-2026-001`) |
| isExternal | boolean | No | Default `false`. If `true`, skips internal master data checks. |
| front | file | Yes | Front face image (JPEG/PNG/WEBP, max 5MB) |
| left | file | Yes | Left angle face image (JPEG/PNG/WEBP, max 5MB) |
| right | file | Yes | Right angle face image (JPEG/PNG/WEBP, max 5MB) |

**Sample cURL**
```bash
curl -X POST "https://dev.jivonex.com/api/face/register" \
  -H "accept: application/json" \
  -H "Authorization: <token>" \
  -H "Content-Type: multipart/form-data" \
  -F "entityId=550e8400-e29b-41d4-a716-446655440000" \
  -F "entityType=DRIVER" \
  -F "name=Raju Kumar" \
  -F "code=DRV-2026-001" \
  -F "isExternal=false" \
  -F "front=@front.jpg;type=image/jpeg" \
  -F "left=@left.jpg;type=image/jpeg" \
  -F "right=@right.jpg;type=image/jpeg"
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "message": "Face registered successfully",
    "data": {
      "entityId": "550e8400-e29b-41d4-a716-446655440000",
      "entityType": "DRIVER",
      "name": "Raju Kumar",
      "code": "DRV-2026-001",
      "imageUrl": "https://storage.googleapis.com/.../FRONT/front.jpg",
      "registeredAt": "2026-10-09T12:15:20.000Z"
    }
  }
}
```

---

### 3.2 Re-Register Face

**Method:** `POST`  
**Endpoint:** `/face/re-register`  
**Content-Type:** `multipart/form-data`

**Description:**  
Replaces an existing face registration for an entity using three mandatory images. Deactivates previous embeddings and creates fresh face embeddings.

**Sample cURL**
```bash
curl -X POST "https://dev.jivonex.com/api/face/re-register" \
  -H "accept: application/json" \
  -H "Authorization: <token>" \
  -H "Content-Type: multipart/form-data" \
  -F "entityId=550e8400-e29b-41d4-a716-446655440000" \
  -F "entityType=DRIVER" \
  -F "name=Raju Kumar" \
  -F "code=DRV-2026-001" \
  -F "front=@front.jpg;type=image/jpeg" \
  -F "left=@left.jpg;type=image/jpeg" \
  -F "right=@right.jpg;type=image/jpeg"
```

---

### 3.3 Verify Face

**Method:** `POST`  
**Endpoint:** `/face/verify`  
**Content-Type:** `multipart/form-data`

**Description:**  
Verifies a captured face image against the entity's registered embedding. Returns match percentage and threshold decision.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| entityId | string | Yes | Entity UUID |
| entityType | string | Yes | `DRIVER`, `VENDOR`, or `EMPLOYEE` |
| image | file | Yes | Face image to verify |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "verified": true,
    "confidence": 0.94,
    "matchPercentage": "94.2%",
    "entityId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

---

### 3.4 Face Status

**Method:** `POST`  
**Endpoint:** `/face/status`  
**Content-Type:** `application/json`

**Request Body**
```json
{
  "entityId": "550e8400-e29b-41d4-a716-446655440000",
  "entityType": "DRIVER"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "isRegistered": true,
    "registeredAt": "2026-10-09T12:15:20.000Z",
    "photoUrl": "https://storage.googleapis.com/.../front.jpg"
  }
}
```

---

## 4. Artificial Intelligence (AI) APIs

**Common Headers for AI APIs**
```http
accept: application/json
Authorization: <token>
company: Jivonex
```

*(Note: Third-party integrations may also authenticate using `x-api-key: <clientApiKey>`)*

---

### 4.1 Extract Tyre Number

**Method:** `POST`  
**Endpoint:** `/ai/extract-tyre-number`  
**Content-Type:** `multipart/form-data`

**Description:** Extracts tyre identification markings and serial numbers using computer vision OCR.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| image | file | Yes | Image of tyre sidewall |
| mode | string | No | `rapid` or `accurate` (default: `accurate`) |

**Sample cURL**
```bash
curl -X POST "https://dev.jivonex.com/api/ai/extract-tyre-number" \
  -H "Authorization: <token>" \
  -H "company: Jivonex" \
  -F "image=@tyre.jpg;type=image/jpeg" \
  -F "mode=rapid"
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Tyre number extracted successfully",
  "data": {
    "status": "success",
    "data": {
      "tyre_number": "MRF123456",
      "confidence": 0.98
    },
    "imagePath": "1024/AI/Tyre/1713000000000-tyre.jpg",
    "imageUrl": "https://storage.googleapis.com/.../1713000000000-tyre.jpg"
  }
}
```

---

### 4.2 Detect Person With Logo and Uniform

**Method:** `POST`  
**Endpoint:** `/ai/detect-person-with-logo-and-uniform`  
**Content-Type:** `multipart/form-data`

**Description:** Detects persons, branding logo, and uniform compliance in driver/worker photos.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file | file | Yes | Photograph of personnel on site |

**Sample cURL**
```bash
curl -X POST "https://dev.jivonex.com/api/ai/detect-person-with-logo-and-uniform" \
  -H "Authorization: <token>" \
  -H "company: Jivonex" \
  -F "file=@person.jpg;type=image/jpeg"
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Person with logo and uniform detected successfully",
  "data": {
    "status": { "code": 200 },
    "message": "Detection successful",
    "data": {
      "total_humans": 1,
      "human_info": [
        {
          "has_logo": true,
          "has_uniform": true,
          "bbox": [696, 219, 1198, 1590]
        }
      ]
    },
    "imagePath": "1024/AI/logoAndUniformDetection/1713000000000-people.jpg",
    "imageUrl": "https://storage.googleapis.com/.../1713000000000-people.jpg"
  }
}
```

---

### 4.3 Extract Container Number

**Method:** `POST`  
**Endpoint:** `/ai/extract-container-number`  
**Content-Type:** `multipart/form-data`

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| image | file | Yes | Photograph of shipping container door/side |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Container number extracted successfully",
  "data": {
    "status": { "code": 200 },
    "message": "Container number extracted",
    "data": {
      "container_number": "JIVU8572109"
    },
    "imagePath": "1024/AI/Container/1713000000000-container.jpg",
    "imageUrl": "https://storage.googleapis.com/.../1713000000000-container.jpg"
  }
}
```

---

### 4.4 Recognize License Plate

**Method:** `POST`  
**Endpoint:** `/ai/recognize-license-plate`  
**Content-Type:** `multipart/form-data`

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| image | file | Yes | Photograph showing vehicle license plate |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "License plate recognized successfully",
  "data": {
    "status": { "code": 200 },
    "message": "License plate recognized",
    "data": {
      "license_plate": "HR55AK8230",
      "confidence": 0.99
    },
    "imagePath": "1024/AI/LicensePlate/1713000000000-plate.jpg",
    "imageUrl": "https://storage.googleapis.com/.../1713000000000-plate.jpg"
  }
}
```

---

### 4.5 Loading Truck With Vehicle Plate

**Method:** `POST`  
**Endpoint:** `/ai/loading_truck_with_vehicle_plate`  
**Content-Type:** `multipart/form-data`

**Description:** Validates loading activity by verifying presence of vehicle number plate along with human detection in the loading dock bay.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file | file | Yes | Bay/dock loading activity photo |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Truck and vehicle plate validated successfully",
  "data": {
    "status": { "code": 200 },
    "data": {
      "vehicle_plate_detected": true,
      "license_plate": "DL01AB1234",
      "humans_detected": 2
    },
    "imagePath": "1024/AI/VehicleValidation/1713000000000-loading.jpg",
    "imageUrl": "https://storage.googleapis.com/.../1713000000000-loading.jpg"
  }
}
```

---

### 4.6 Check Duplicate Image

**Method:** `POST`  
**Endpoint:** `/ai/check-duplicate-image`  
**Content-Type:** `multipart/form-data`

**Description:** Checks whether an uploaded photo is a perceptual duplicate against the tenant's image database using perceptual hash (pHash) and embeddings.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| image | file | Yes | Target image |
| folderName | string | No | Search within specific category folder |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Duplicate image check completed",
  "data": {
    "status": { "code": 200 },
    "data": {
      "is_duplicate": false,
      "max_similarity": 0.32,
      "duplicate_matches": []
    },
    "imagePath": "1024/AI/DuplicateImage/1713000000000-proof.jpg",
    "imageUrl": "https://storage.googleapis.com/.../1713000000000-proof.jpg"
  }
}
```

---

### 4.7 Compare Duplicate Images

**Method:** `POST`  
**Endpoint:** `/ai/check-duplicate-image/compare`  
**Content-Type:** `multipart/form-data`

**Description:** Directly compares two images side-by-side to determine similarity and detect duplicates.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| source_image | file | Yes | Primary image |
| candidate_image | file | Yes | Secondary image to compare against |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Duplicate images compared successfully",
  "data": {
    "status": { "code": 200 },
    "data": {
      "is_duplicate": true,
      "similarity_score": 0.96,
      "hash_difference": 2
    },
    "publicUrl": "https://storage.googleapis.com/.../source.jpg"
  }
}
```

---

### 4.8 User Folder Duplicate Summary

**Method:** `POST`  
**Endpoint:** `/ai/user-folder-duplicate-summary`  
**Content-Type:** `application/json`

**Description:** Summarizes duplicate image clusters grouped by user and upload folder.

**Request Body**
```json
{
  "userId": "EMP001",
  "folderName": "delivery-proofs"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Data loaded",
  "data": {
    "totalDuplicateImages": 14,
    "rows": [
      {
        "userId": "EMP001",
        "userName": "Ramesh Sharma",
        "totalDuplicateCount": 14,
        "folders": [
          {
            "folderName": "delivery-proofs",
            "totalImages": 120,
            "duplicateCount": 14,
            "countOfSets": 4
          }
        ]
      }
    ]
  }
}
```

---

### 4.9 User Folder Duplicate Details

**Method:** `POST`  
**Endpoint:** `/ai/user-folder-duplicate-details`  
**Content-Type:** `application/json`

**Request Body**
```json
{
  "userId": "EMP001",
  "folderName": "delivery-proofs",
  "page": 1,
  "limit": 10
}
```

---

### 4.10 Bulk Save Folder Embeddings

**Method:** `POST`  
**Endpoint:** `/ai/bulk-save-folder-embeddings`  
**Content-Type:** `application/json`

**Description:** Synchronizes up to 1000 perceptual image hashes into the AI embedding vector store.

**Request Body**
```json
{
  "records": [
    {
      "bucketName": "stage-innolabs",
      "folderName": "delivery-proof",
      "image": "1024/delivery/img001.jpg",
      "pHash": "e4f8b9a1c2d3e4f5"
    }
  ]
}
```

---

### 4.11 Bulk Update Folder Image Metadata

**Method:** `POST`  
**Endpoint:** `/ai/bulk-update-folder-image-metadata`  
**Content-Type:** `application/json`

**Description:** Updates comprehensive business tags, coordinates, and invoice references on existing stored folder images.

**Request Body**
```json
{
  "folderName": "delivery-proof",
  "records": [
    {
      "imageName": "img001.jpg",
      "CFRNo": "CFR-1029",
      "GBONo": "GBO-8910",
      "documentType": "POD",
      "documentNumber": "POD-0912",
      "employeeCode": "EMP-045",
      "employeeName": "Ramesh Sharma",
      "category": "Household",
      "group": 1,
      "groupCount": 2,
      "latitude": 28.4595,
      "longitude": 77.0266,
      "uploadDate": "2026-10-09T08:30:00.000Z"
    }
  ]
}
```

---

### 4.12 Classify Document

**Method:** `POST`  
**Endpoint:** `/ai/classify-document`  
**Content-Type:** `multipart/form-data`

**Description:** Identifies document category (e.g. RC, Driving License, Pan Card, Invoice, GC, Fitness Certificate).

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file | file | Yes | Document image or PDF |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Document classified successfully",
  "data": {
    "status": { "code": 200 },
    "data": {
      "document_type": "Logistics_Document",
      "document_sub_type": "GC_Front",
      "confidence": 0.97
    },
    "imagePath": "1024/AI/DocumentClassification/1713000000000-doc.jpg",
    "imageUrl": "https://storage.googleapis.com/.../1713000000000-doc.jpg"
  }
}
```

---

### 4.13 Compare Document Classification

**Method:** `POST`  
**Endpoint:** `/ai/classify-document/compare`  
**Content-Type:** `multipart/form-data`

**Description:** Compares two documents to verify if both belong to the same category or represent identical records.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file1 | file | Yes | First document |
| file2 | file | Yes | Second document to compare |

---

### 4.14 Extract Document Classification

**Method:** `POST`  
**Endpoint:** `/ai/document-classification/extract`  
**Content-Type:** `multipart/form-data`

**Description:** Performs specialized OCR extraction based on specified document type and sub-type.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file | file | Yes | Document image or PDF |
| document_type | string | No | Document type (default: `Logistics_Document`) |
| document_sub_type | string | No | Sub-type (default: `GC_Front`) |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Document classification extracted successfully",
  "data": {
    "extractedData": {
      "consignmentNumber": "CN030210T",
      "date": "2026-10-09",
      "consignor": "Infosys Technologies Ltd",
      "consignee": "Infosys Technologies Ltd",
      "packages": 10,
      "weight": 500.5
    },
    "gcsPath": "1024/AI/DocumentClassificationExtract/1713000000000-document.jpg",
    "publicUrl": "https://storage.googleapis.com/.../document.jpg"
  }
}
```

---

### 4.15 Extract Odometer Reading

**Method:** `POST`  
**Endpoint:** `/ai/document-classification/extract-odometer`  
**Content-Type:** `multipart/form-data`

**Description:** Extracts digital or analog kilometer reading from dashboard photos.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file | file | Yes | Odometer dashboard photograph |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Odometer reading extracted successfully",
  "data": {
    "status": { "code": 200 },
    "data": {
      "odometer_reading": 125430,
      "confidence": 0.98
    },
    "publicUrl": "https://storage.googleapis.com/.../odometer.jpg"
  }
}
```

---

### 4.16 Extract Invoice

**Method:** `POST`  
**Endpoint:** `/ai/extract-invoice`  
**Content-Type:** `multipart/form-data`

**Description:** Extracts line items, taxes, party names, and amounts from PDF invoices using pre-configured templates.

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| pdf | file | Yes | Invoice PDF document (or `file`) |
| template_name | string | Yes | Template name (e.g. `JIVONEX_STANDARD`, `SRI HARSHA`) |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Invoice extracted successfully",
  "data": {
    "status": { "code": 200 },
    "data": {
      "invoiceNumber": "INV-2026-0891",
      "invoiceDate": "2026-10-01",
      "vendorGstin": "07AAAAA0000A1Z5",
      "customerGstin": "27BBBBB0000B1Z6",
      "taxableAmount": 85000.00,
      "cgst": 7650.00,
      "sgst": 7650.00,
      "totalAmount": 100300.00
    }
  }
}
```

---

### 4.17 Invoice Extraction Update (Callback)

**Method:** `POST`  
**Endpoint:** `/ai/extract-invoice/update`  
**Headers:** `x-ai-invoice-webhook-secret: <secret>`  
**Content-Type:** `application/json`

**Description:** Webhook callback endpoint used by asynchronous invoice extraction engines to notify completion.

**Request Body**
```json
{
  "job_id": "job-inv-987654",
  "status": "SUCCESS",
  "data": {
    "invoiceNumber": "INV-2026-0891",
    "totalAmount": 100300.00
  }
}
```

---

### 4.18 Extract GC Details

**Method:** `POST`  
**Endpoint:** `/ai/extract-gc-details`  
**Content-Type:** `multipart/form-data`

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file | file | Yes | Scanned copy of physical Goods Consignment (GC) |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "GC details extracted successfully",
  "data": {
    "status": { "code": 200 },
    "data": {
      "gc_number": "CN030210T",
      "origin": "Gurgaon",
      "destination": "Mumbai",
      "packages": 10,
      "chargeable_weight": 500.5
    }
  }
}
```

---

### 4.19 Extract Contract Clauses

**Method:** `POST`  
**Endpoint:** `/ai/extract-contract-clauses`  
**Content-Type:** `multipart/form-data`

**Request Parameters**

| Field | Type | Required | Description |
|---|---|---|---|
| file | file | Yes | Contract agreement PDF or document |
| returnExcel | boolean | No | Optional. If `true`, returns parsed Excel download. |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Contract clauses extracted successfully",
  "data": {
    "status": { "code": 200 },
    "data": {
      "clauses": [
        { "title": "Payment Terms", "text": "Net 30 days from submission" },
        { "title": "Detention Charges", "text": "INR 1500 per day after 24 hrs free time" }
      ]
    }
  }
}
```

---

### 4.20 Contract Clause Extraction Callback

**Method:** `POST`  
**Endpoint:** `/ai/extract-contract-clauses/callback`  
**Headers:** `x-ai-contract-clause-webhook-secret: <secret>`  
**Content-Type:** `application/json`

**Request Body**
```json
{
  "job_id": "job-clause-12345",
  "status": "SUCCESS",
  "data": {
    "clauses": []
  }
}
```

---

### 4.21 Optimize Route

**Method:** `POST`  
**Endpoint:** `/ai/route-optimize`  
**Content-Type:** `application/json`

**Description:** Solves multi-stop routing optimization with start/end coordinate constraints.

**Request Body**
```json
{
  "start_location": { "lat": 28.4595, "lng": 77.0266 },
  "end_location": { "lat": 19.0760, "lng": 72.8777 },
  "locations": [
    { "lat": 26.9124, "lng": 75.7873 },
    { "lat": 23.0225, "lng": 72.5714 }
  ]
}
```

---

### 4.22 Plan Nav Route

**Method:** `POST`  
**Endpoint:** `/ai/nav-route/plan`  
**Content-Type:** `application/json`

**Description:** Comprehensive trip routing with dwell times, time windows, and cargo volume tracking per stop.

**Request Body**
```json
{
  "start_time": "09:00",
  "vehicle_type": "32 FT SXL",
  "avoid_highways": false,
  "avoid_tolls": false,
  "num_trips": 1,
  "start_point": {
    "lat": 28.6139,
    "lng": 77.2090,
    "dwell_minutes": 30,
    "window_open": "08:00",
    "window_close": "10:00",
    "items": []
  },
  "stops": [
    {
      "lat": 28.7041,
      "lng": 77.1025,
      "dwell_minutes": 45,
      "window_open": "10:00",
      "window_close": "12:00",
      "items": [
        { "name": "Industrial Parts", "volume_cft": 150 }
      ]
    }
  ]
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "total_distance_km": 42.5,
    "estimated_duration_minutes": 115,
    "legs": [
      {
        "from": "Start Point",
        "to": "Stop 1",
        "distance_km": 42.5,
        "eta": "10:15"
      }
    ]
  }
}
```

---

### 4.23 Bulk Save Voice Call Logs

**Method:** `POST`  
**Endpoint:** `/ai/bulk-save-voice-call-logs`  
**Content-Type:** `application/json`

**Description:** Logs call center recordings and complete quality-audit analytics for customer and driver interactions.

**Request Body**
```json
{
  "callNumber": "CALL-2026-9901",
  "callVlogNumber": "VLOG-0912",
  "callLeadId": "LEAD-1002",
  "callStartTime": "2026-10-09T09:15:00.000Z",
  "callEndTime": "2026-10-09T09:18:00.000Z",
  "duration": "180",
  "callType": "Inbound",
  "callCli": "9876543210",
  "callServiceName": "Customer Support",
  "callAgentName": "Rahul Sharma",
  "callAgentTerminal": "TERM-04",
  "callAgentLoginId": "9821100826",
  "callEndTypeName": "Normal",
  "callTrunkNumber": "TRK-01",
  "callReadFlag": "READ",
  "callDni": "1800123456",
  "subDisposition": "Booking Inquiry",
  "callConference": "No",
  "summary": "Customer inquired about consignment delivery status for Mumbai route.",
  "transcription": "Agent: Thank you for calling Jivonex Logistics. How can I help you? Customer: Where is my consignment CN030210T? Agent: It has reached Mumbai central hub.",
  "sentiment": "Positive",
  "sentiment_customer": "Satisfied",
  "sentiment_executive": "Polite",
  "rating": "5",
  "comments": "Handled professionally with swift resolution.",
  "feedback": "Excellent communication"
}
```

**Success Response (200 OK)**
```json
{
  "status": { "code": 200 },
  "message": "Voice call log saved successfully",
  "data": {
    "id": "voice-call-uuid-1234"
  }
}
```

---

### 4.24 Search Agent Audit Logs

**Method:** `POST`  
**Endpoint:** `/ai/agent-audit/search`  
**Content-Type:** `application/json`

**Request Body**
```json
{
  "page": 1,
  "limit": 10,
  "agentLoginId": "9821100826",
  "agentName": "Rahul Sharma",
  "rating": "5",
  "sortBy": "createdAt",
  "sortOrder": "desc"
}
```

---

## 5. Location & Distance Utilities

### 5.1 Get Location Details

**Method:** `POST`  
**Endpoint:** `/public/getLocation`  
**Headers:** `Authorization: <token>`, `company: Jivonex`  
**Content-Type:** `application/json`

**Description:** Resolves geographic coordinates, address components, and state/city metadata for a given query string.

**Request Body**
```json
{
  "address": "DLF Cyber City, Sector 24, Gurugram, Haryana"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "latitude": 28.4908,
    "longitude": 77.0898,
    "formattedAddress": "DLF Cyber City, DLF Phase 2, Sector 24, Gurugram, Haryana 122002",
    "city": "Gurugram",
    "state": "Haryana",
    "postalCode": "122002"
  }
}
```

---

### 5.2 Get Distance Between Locations

**Method:** `POST`  
**Endpoint:** `/public/getKilometer`  
**Headers:** `Authorization: <token>`, `company: Jivonex`  
**Content-Type:** `application/json`

**Description:** Calculates road distance in kilometers between two locations.

**Request Body**
```json
{
  "source": "Gurgaon",
  "destination": "Mumbai"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "source": "Gurgaon",
    "destination": "Mumbai",
    "distanceKm": 1405.6
  }
}
```

---

## 6. Contract Rate Calculation

### 6.1 Calculate Contract Rate

**Method:** `POST`  
**Endpoint:** `/public/contract-rate`  
**Headers:** `apikey: <clientApiKey>`, `Content-Type: application/json`

**Description:** Computes freight rate based on active customer contract rate charts. Automatically deduplicates multiple `PerOrder` entries by rate chart ID.

**Request Body**
```json
{
  "customerContractId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "sourceBranchId": "13706e85-3ac2-473a-a4a0-d62534cf0fe4",
  "destinationBranchId": "55305339-9394-424c-9e20-7f24416ffd27",
  "vehicleTypeId": "b089517c-2b2b-4431-adc5-59b09c12a284",
  "weight": 12.5,
  "volume": 35.0,
  "distance": 1400.0
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "calculatedRate": 45000.00,
    "rateBasis": "PerOrder",
    "currency": "INR",
    "freightElements": [
      { "name": "Basic Freight", "amount": 42000.00 },
      { "name": "Fuel Surcharge", "amount": 3000.00 }
    ]
  }
}
```

---

## 7. Standard APIs (Human-Readable Master & Transactional Ingestion)

The Standard APIs are built specifically for seamless third-party ERP and TMS integrations. **No internal database UUIDs are required.** Master lookups (Customers, Branches, Vehicle Types, Items, Stores) are resolved automatically by name or code.

**Common Standard API Headers**
```http
accept: application/json
Authorization: <token>
company: Jivonex
role: <roleId>
branch: <branchId>
Content-Type: application/json
```

*(Note: Multipart requests use `multipart/form-data` with files).*

---

### 7.1 Add Booking

**Method:** `POST`  
**Endpoint:** `/standardApi/addBooking`  
**Content-Type:** `application/json`

**Description:**  
Creates single or bulk booking orders. Resolves customer via `billingPartyCode`, consignor, consignee, vehicle type, and branch network automatically. Standard API bookings are automatically confirmed on creation.

**Request Body (Comprehensive Single Booking)**
```json
{
  "gboNo": "EXT-ORD-2026-00891",
  "billingPartyCode": "BP-001",
  "customerPRRef": "PO-2026-98741",
  "consignorCode": "SHIP-001",
  "consigneeCode": "SHIP-002",
  "transportServiceName": "Transportation",
  "subServiceNames": ["FTL Transportation"],
  "vehicleTypeName": "32 FT SXL",
  "riskCoverName": "Customer",
  "pickupDateTime": "2026-10-20T10:00:00.000Z",
  "edd": "2026-10-23T14:00:00.000Z",
  "rdd": "2026-10-23T18:00:00.000Z",
  "loadWeight": 12500.0,
  "loadWeightUom": "KG",
  "totalWeight": 12500.0,
  "riskCoverAmount": 500000,
  "bookingBranchCode": "BR-001",
  "servingBranchCode": "BR-002",
  "deliveryBranchCode": "BR-003",
  "serviceNetworkName": "Delhi-Mumbai Express",
  "remarks": "Priority industrial consignment",
  "isHazordous": false,
  "dropByConsignor": false,
  "pickupByConsignee": false,
  "submit": true
}
```

**Request Body (Batch / Bulk Bookings in One Request)**
```json
[
  {
    "gboNo": "EXT-ORD-2026-00901",
    "billingPartyCode": "BP-001",
    "consignorCode": "SHIP-001",
    "consigneeCode": "SHIP-002",
    "vehicleTypeName": "32 FT SXL",
    "pickupDateTime": "2026-10-20T10:00:00.000Z",
    "rdd": "2026-10-23T18:00:00.000Z",
    "loadWeight": 12500.0,
    "bookingBranchCode": "BR-001",
    "servingBranchCode": "BR-002",
    "deliveryBranchCode": "BR-003",
    "submit": true
  },
  {
    "gboNo": "EXT-ORD-2026-00902",
    "billingPartyCode": "BP-002",
    "consignorCode": "SHIP-003",
    "consigneeCode": "SHIP-004",
    "vehicleTypeName": "14T Container",
    "pickupDateTime": "2026-10-21T08:00:00.000Z",
    "rdd": "2026-10-24T12:00:00.000Z",
    "loadWeight": 9500.0,
    "bookingBranchCode": "BR-001",
    "servingBranchCode": "BR-001",
    "deliveryBranchCode": "BR-004",
    "submit": true
  }
]
```

**Request Parameters Reference**

| Field | Type | Required | Description |
|---|---|---|---|
| `billingPartyCode` | string | Yes | Billing Party code (resolves Customer internally) |
| `gboNo` | string | No | External reference order number (mapped as `bookingNo`) |
| `consignorCode` / `consignorName` | string | Conditional | At least one required |
| `consigneeCode` / `consigneeName` | string | Conditional | At least one required |
| `transportServiceName` | string | No | Defaults to `Transportation` |
| `subServiceNames` | array / string | No | Defaults to `["FTL Transportation"]` |
| `vehicleTypeName` | string | No | Vehicle type name in master (e.g. `32 FT SXL`) |
| `riskCoverName` | string | No | `'O'` or `'Carrier'`, `'C'` or `'Customer'` (default: `Customer`) |
| `pickupDateTime` | string | Yes | ISO timestamp for pickup |
| `rdd` | string | Yes | Required delivery date (ISO timestamp) |
| `edd` | string | No | Expected delivery date (ISO timestamp) |
| `loadWeight` | number | No | Consignment weight (strictly in KG) |
| `bookingBranchCode` / `bookingBranchName` | string | No | Booking origin branch |
| `servingBranchCode` / `servingBranchName` | string | No | Serving/pickup branch |
| `deliveryBranchCode` / `deliveryBranchName` | string | No | Delivery destination branch |
| `submit` | boolean | No | Standard API confirms booking automatically |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "message": "Booking created successfully",
    "data": {
      "id": "7b8f9e21-41d3-4a65-b1a9-9c7a23ef4512",
      "bookingNo": "EXT-ORD-2026-00891",
      "customerPRRef": "PO-2026-98741",
      "customerName": "Apex Freight Solutions Pvt. Ltd.",
      "consignorName": "Apex Freight - Gurgaon Warehouse",
      "consigneeName": "Apex Freight - Mumbai Central Hub",
      "transportServiceName": "Transportation",
      "subServices": ["FTL Transportation"],
      "vehicleType": "32 FT SXL",
      "servingBranch": "Gurgaon",
      "deliveryBranch": "Mumbai",
      "bookingBranch": "Gurgaon",
      "pickupDateTime": "2026-10-20T10:00:00.000Z",
      "rdd": "2026-10-23T18:00:00.000Z",
      "edd": "2026-10-23T14:00:00.000Z",
      "status": "Confirmed",
      "submit": true
    }
  }
}
```

---

### 7.2 Add GC (Goods Consignment)

**Method:** `POST`  
**Endpoint:** `/standardApi/addGC`  
**Content-Type:** `application/json`

**Description:**  
Creates a Goods Consignment Note. If `bookingId` is omitted, a corresponding booking is auto-generated.

**Request Body**
```json
{
  "customerCode": "CUST002",
  "customerName": "Infosys Technologies Ltd",
  "consignorCode": "SHIP006",
  "consignorName": "Infosys Technologies Ltd - Delhi",
  "consigneeCode": "SHIP009",
  "consigneeName": "Infosys Technologies Ltd - Gurgaon",
  "gcTypeName": "HHG",
  "bookingBranchCode": "BR-001",
  "servingBranchCode": "BR-002",
  "deliveryBranchCode": "BR-003",
  "transportServiceName": "Transportation",
  "subServiceNames": ["PTL Transportation"],
  "riskCoverName": "Customer",
  "rdd": "2026-10-25T18:30:00.000Z",
  "edd": "2026-10-24T18:30:00.000Z",
  "pickupDateTime": "2026-10-21T18:30:00.000Z",
  "bookingId": "optional-existing-booking-uuid",
  "customerPRRef": "PO-9021",
  "remarks": "Handle with care",
  "isHazordous": false,
  "pickupByConsignee": false,
  "dropByConsignor": false,
  "submit": true,
  "totalPackages": 10,
  "totalWeight": 500.5,
  "totalVolume": 20.0,
  "riskCoverAmount": 100000
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "GC created successfully",
  "data": {
    "id": "dfe04eb1-88a8-41b6-aaee-94949993df00",
    "gcNumber": "CN030210T",
    "gcDate": "2026-10-09 12:45:33",
    "gcType": "HHG",
    "customerName": "Infosys Technologies Ltd",
    "consignorName": "Infosys Technologies Ltd - Delhi",
    "consigneeName": "Infosys Technologies Ltd - Gurgaon",
    "totalPackages": 10,
    "totalWeight": 500.5,
    "submit": true
  }
}
```

---

### 7.3 Allocate Trip

**Method:** `POST`  
**Endpoint:** `/standardApi/allocateTrip`  
**Content-Type:** `application/json`

**Description:**  
Allocates jobs to create a consolidated vehicle trip. When `ownershipType: "Own"`, resolves vehicle and driver internally and automatically links or generates a TripSheet.

**Request Body (Loaded Trip with Jobs)**
```json
{
  "vehicleTypeName": "14T Container",
  "source": "Delhi",
  "via": ["Jaipur"],
  "destination": "Mumbai",
  "transportMode": "Road",
  "ownershipType": "Own",
  "loadStatus": "LOADED",
  "vehicleNumber": "HR55X8888",
  "driverMobile": "9876543210",
  "jobNames": ["JOB-001", "JOB-002"],
  "legBehavior": ["Pickup", "Delivery"],
  "startDate": "2026-10-20T08:00:00.000Z",
  "endDate": "2026-10-22T08:00:00.000Z",
  "routeName": "Delhi-Mumbai Express",
  "routeKm": 1400
}
```

**Request Body (Empty Vehicle Repositioning)**
```json
{
  "vehicleTypeName": "14T Container",
  "source": "Delhi",
  "destination": "Jaipur",
  "transportMode": "Road",
  "ownershipType": "Own",
  "loadStatus": "EMPTY",
  "vehicleNumber": "HR55X8888",
  "driverMobile": "9876543210",
  "startDate": "2026-10-20T08:00:00.000Z",
  "routeName": "Delhi to Jaipur – Road",
  "routeKm": 280
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "message": "Trip allocated successfully",
    "trip": {
      "id": "trip-uuid-1234",
      "tripNumber": "TRIP-2026-0001",
      "source": "Delhi",
      "destination": "Mumbai",
      "routeName": "Delhi-Mumbai Express",
      "routeKm": 1400,
      "totalWeight": 500.5,
      "totalVolume": 20.0
    },
    "tripSheet": {
      "id": "ts-uuid-5678",
      "tripSheetNumber": "TS-2026-00042"
    },
    "isNewTripSheet": true,
    "assignedJobs": 2
  }
}
```

---

### 7.4 Add Ship Point

**Method:** `POST`  
**Endpoint:** `/standardApi/addShipPoint`  
**Content-Type:** `application/json`

**Description:**  
Creates a new Ship Point (Branch, Hub, or Consignor-Consignee) in the TMS without requiring database UUIDs. Supports both `OWN` and `DEALER` consignee types with automatic address and code generation.

**Request Body**
```json
{
  "code": "SHIP-JIV-001",
  "customer": "CUST001",
  "consigneeType": "OWN",
  "dealerName": null,
  "state": "Delhi",
  "city": "Delhi GPO",
  "postalCode": "110006",
  "address1": "Plot 45, Phase 2, Industrial Area",
  "address2": "Near Inland Container Depot",
  "locationName": "Industrial Hub",
  "geofencingStatus": "YES",
  "latitude": 28.6139,
  "longitude": 77.2090,
  "googleLocation": "https://maps.google.com/?q=28.6139,77.2090",
  "contactPerson": "Ramesh Kumar",
  "contactPhone": "9876543210",
  "contactEmail": "ramesh@jivonex.com"
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "data": {
    "message": "ShipPoint added successfully",
    "data": {
      "id": "b1d51a22-9e64-4899-b8fb-74ff86dc3ea9",
      "code": "SHIP-JIV-001",
      "name": "OWN - Apex Freight Solutions Pvt. Ltd. - Delhi GPO - 110006",
      "consigneeType": "OWN",
      "customerName": "Apex Freight Solutions Pvt. Ltd.",
      "address1": "Plot 45, Phase 2, Industrial Area",
      "contactPerson": "Ramesh Kumar"
    }
  }
}
```

---

### 7.5 Add / Upsert Vehicle

**Method:** `POST`  
**Endpoint:** `/standardApi/addVehicle`  
**Content-Type:** `application/json` or `multipart/form-data`  
**Access Key:** `standardApi.addVehicle`  
**Prisma Master Table:** `MST_FLT_Vehicle`

**Description:**  
Creates or updates vehicle master records (`MST_FLT_Vehicle`) using **UPSERT** logic. If a vehicle matching `vehicleNumber` exists for the current client and company, it automatically updates technical specifications, GPS devices, insurances, preferred customers, and audit logs. If no match exists, it creates a new vehicle.

**Key Validations & System Rules:**
- **UPSERT Logic:** Automatically searches for an existing vehicle by `vehicleNumber` under `(clientId, companyId)`. If found, triggers `updateVehicle`; otherwise, triggers `addVehicle`.
- `vehicleNumber` is mandatory, automatically trimmed, and uppercased.
- `ownershipType` is mandatory and must strictly be one of: `"Own"`, `"Market"`, `"Dedicated"`, `"Associate"`, `"Contracted"`.
- `vehicleType` (or `vehicleTypeName`) is mandatory and resolved from `MST_FLT_Vehicle_Type`.
- `fleetTraffic` (or `fleetTrafficName`) is mandatory and resolved from `MST_FLT_Fleet_Traffic`.
- `controllingLocation` / `fleetHub` resolves against `MST_ADM_Branch`. If omitted, automatically defaults to `fleetTraffic.branchId`.
- `make` (OEM) resolves against `MST_FLT_OEM`.
- `model` resolves against `MST_FLT_Product_Model` and verifies that the model belongs to the specified `make`.
- `ownerName`: If omitted and `ownershipType === "Own"`, automatically defaults to `"Own"`; otherwise defaults to the resolved vendor name or `vehicleNumber`.
- For `"Own"` vehicles, automatically initializes vehicle ledger mapping and initial daily KM logging.

**Supported Lookups & Master References:**
| Input Field | Target Master Table / Enum | Match Attributes | Default / Fallback |
| :--- | :--- | :--- | :--- |
| `vehicleType` / `vehicleTypeName` | `MST_FLT_Vehicle_Type` | `id`, `nameCode`, `vehicleType` | **Mandatory** |
| `fleetTraffic` / `fleetTrafficName` | `MST_FLT_Fleet_Traffic` | `id`, `nameCode`, `fleetTraffic` | **Mandatory** |
| `ownershipType` | `enum TypeOfOwnership` | `"Own"`, `"Market"`, `"Dedicated"`, `"Associate"`, `"Contracted"` | **Mandatory** |
| `controllingLocation` / `fleetHub` | `MST_ADM_Branch` | `id`, `branchName`, `branchCode`, `nameCode` | Falls back to `fleetTraffic.branchId` |
| `make` / `oem` / `manufacturer` | `MST_FLT_OEM` | `id`, `oemName` | `null` |
| `model` / `modelNo` / `modelName` | `MST_FLT_Product_Model` | `id`, `modelNo`, `modelName` (validates `makeId`) | `null` |
| `segment` / `vehicleSegment` | `MST_GBL_GeneralCode` | `codeType: "VehicleSegment"`, `codeValue` | `null` |
| `emissionStandard` | `MST_GBL_GeneralCode` | `codeType: "EmissionStandard"`, `codeValue` | `null` |
| `dealerType` | `MST_GBL_GeneralCode` | `codeType: "DealerType"`, `codeValue` | `null` |
| `vendor` / `vendorName` / `vendorCode` | `MST_ACT_Vendor` | `id`, `code`, `name` | `null` |
| `dealerName` / `dealerVendor` | `MST_ACT_Vendor` | `id`, `code`, `name` | `null` |
| `vehicleStatus` | `MST_GBL_GeneralCode` | `codeType: "VehicleStatus"`, `codeValue` | `null` |

**Request Payload:**
```json
{
  "vehicleNumber": "HR55AB8230",
  "ownershipType": "Own",
  "vehicleType": "32 FT SXL",
  "fleetTraffic": "North Zone Traffic",
  "controllingLocation": "Delhi Fleet Hub",
  "make": "Tata Motors",
  "model": "Prima 5530",
  "segment": "HCV",
  "emissionStandard": "BS6",
  "dealerType": "Authorized",
  "vendor": "Shiv Shakti Logistics",
  "dealerName": "ABC Motors Ltd",
  "vehicleStatus": "Active",
  "ownerName": "Jivonex Logistics Ltd",
  "registrationDate": "2024-01-15T00:00:00.000Z",
  "purchaseDate": "2024-01-20T00:00:00.000Z",
  "amcUpto": "2026-01-20T00:00:00.000Z",
  "initialKm": 1500,
  "initialKmDate": "2024-01-20T00:00:00.000Z",
  "capacityRcTon": 35.0,
  "tareWeightTon": 12.5,
  "goodsWeightAllowedTon": 22.5,
  "grossWeightAllowedTon": 35.0,
  "dimensions": 32.0,
  "totalTyres": 10,
  "noOfTyresWithoutStepney": 10,
  "noOfStepney": 1,
  "yearOfManufacturing": 2023,
  "chassisNumber": "MAT12345678ABCD90",
  "engineNumber": "ENG9876543210",
  "hypothecated": false,
  "hypothecatedBank": "HDFC Bank Ltd",
  "isAC": true,
  "fleetSupervisor": "Rajesh Sharma",
  "gpsDevices": [
    {
      "deviceType": "AIS140",
      "vendor": "TrackMate Technologies",
      "imeiNumber": "867543210987654"
    }
  ],
  "insurances": [
    {
      "insuranceVendor": "Bajaj Allianz",
      "insuranceCompany": "Bajaj Allianz General Insurance",
      "policyNumber": "POL-2024-009182",
      "validFrom": "2024-01-01T00:00:00.000Z",
      "validUpto": "2025-01-01T00:00:00.000Z",
      "agentCode": "AGT-101",
      "agentName": "Suresh Sharma"
    }
  ],
  "preferredCustomers": [
    "Hindustan Consumer Goods Ltd",
    "CUST0045"
  ]
}
```

**Success Response (200 OK):**
```json
{
  "status": "success",
  "message": "Vehicle added successfully",
  "data": {
    "id": "c8a41234-5678-90ab-cdef-1234567890ab",
    "vehicleNumber": "HR55AB8230",
    "ownershipType": "Own",
    "vehicleTypeId": "b089517c-2b2b-4431-adc5-59b09c12a284",
    "fleetTrafficId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "controllingLocationId": "13706e85-3ac2-473a-a4a0-d62534cf0fe4",
    "ownerName": "Jivonex Logistics Ltd",
    "capacityRcTon": 35.0,
    "tareWeightTon": 12.5,
    "goodsWeightAllowedTon": 22.5,
    "grossWeightAllowedTon": 35.0,
    "totalTyres": 10,
    "yearOfManufacturing": 2023,
    "chassisNumber": "MAT12345678ABCD90",
    "engineNumber": "ENG9876543210",
    "initialKm": 1500,
    "clientId": 1024,
    "companyId": "2c166e08-1530-4cdb-9550-eb0676693b08",
    "createdAt": "2026-11-16T10:00:00.000Z"
  }
}
```

---

### 7.6 Add / Upsert Driver

**Method:** `POST`  
**Endpoint:** `/standardApi/addDriver`  
**Content-Type:** `multipart/form-data` or `application/json`  
**Access Key:** `standardApi.addDriver`  
**Prisma Master Table:** `MST_FLT_Driver`

**Description:**  
Creates or updates driver master records (`MST_FLT_Driver`) using **UPSERT** logic. The match condition for UPSERT is driver **`code` ONLY** (`code` or `driverCode`). If a driver matching the provided `code` exists, it updates the driver profile, addresses, uploaded documents, and linked user credentials. If no match exists (or if `code` is omitted), it creates a new driver record.

**Key Validations & System Rules:**
- **UPSERT Match Condition:** Strictly matches existing drivers by **`code` only** under `(clientId, companyId)`.
  - **Match Found:** Calls `driverService.updateDriver` to update the existing record.
  - **No Match Found (or no code provided):** Calls `driverService.addDriver` to create a new driver.
- `name` is mandatory.
- `licenseNumber` is mandatory (auto-capitalized).
- `mobile` is mandatory (10-digit mobile number).
- **Conflict & Duplicate Prevention:**
  - When **updating**: Verifies that any updated `licenseNumber`, `mobile`, `email`, or `passportNumber` does not collide with another driver record.
  - When **creating**: Enforces uniqueness across `licenseNumber`, `mobile`, `email`, and `passportNumber` against all existing drivers in the tenant/company.
- **Marital Status Enum Normalization:** `maritalStatus` must strictly be one of: `"Single"`, `"Married"`, `"Divorced"`, `"Widowed"` (case-insensitive string matching to `enum MaritalStatus`).
- **File Uploads:** When submitted as `multipart/form-data`, file binaries in `files` and corresponding metadata in `documentsMeta` (JSON string) are uploaded to storage and linked to `MST_GBL_Document`.

**Supported Lookups & Master References:**
| Input Field | Target Master Table / Enum | Match Attributes | Default / Fallback |
| :--- | :--- | :--- | :--- |
| `licenseType` / `licenseTypeName` | `MST_GBL_GeneralCode` | `codeType: "licenseType"`, `codeValue` | `null` |
| `employmentType` / `employmentTypeName` | `MST_GBL_GeneralCode` | `codeType: "employmentType"`, `codeValue` | `null` |
| `status` / `driverStatus` | `MST_GBL_GeneralCode` | `codeType: "DriverStatus"`, `codeValue` | `null` |
| `permCountry` / `tempCountry` | `MST_ADM_GEO_Country` | `name`, `code` | `null` |
| `permState` / `tempState` | `MST_ADM_GEO_State` | `name`, `code` | `null` |
| `permCity` / `tempCity` | `MST_ADM_GEO_City` | `name` (filtered by state) | `null` |
| `permPincode` / `tempPincode` | `MST_OPS_GEO_PostalCode_Area`| `postalCode` | `null` |
| `branch` / `branchName` | `MST_ADM_Branch` | `id`, `branchName`, `branchCode` | `null` |

**Request Payload:**
```json
{
  "name": "Ramesh Sharma",
  "driverCode": "DR-12345",
  "licenseNumber": "DL0420230012345",
  "mobile": "9876543210",
  "email": "ramesh.sharma@jivonex.com",
  "licenseType": "HTV",
  "licenseIssueDate": "2020-01-15T00:00:00.000Z",
  "licenseValidTill": "2030-01-15T00:00:00.000Z",
  "licenseAuthority": "RTO Delhi West",
  "licenseAddress": "Janakpuri, New Delhi",
  "licenseVerified": true,
  "dateOfBirth": "1990-05-12T00:00:00.000Z",
  "dateOfJoining": "2024-01-01T00:00:00.000Z",
  "fatherName": "Suresh Sharma",
  "motherName": "Geeta Sharma",
  "employmentType": "Permanent",
  "maritalStatus": "Married",
  "religion": "Hindu",
  "passportNumber": "Z1234567",
  "payCardNumber": "PAY987654",
  "alternateContact1": "9876543211",
  "alternateContact2": "9876543212",
  "permAddressLine1": "H.No 123, Street 4",
  "permAddressLine2": "Block C, Sector 12",
  "permCity": "Delhi",
  "permState": "Delhi",
  "permCountry": "India",
  "permPincode": "110001",
  "tempAddressLine1": "H.No 456, Street 8",
  "tempAddressLine2": "Block D, Sector 15",
  "tempCity": "Delhi",
  "tempState": "Delhi",
  "tempCountry": "India",
  "tempPincode": "110001",
  "branch": "Delhi Hub",
  "openingBalance": 0.0,
  "faceRegistered": false,
  "remarks": "Experienced heavy vehicle driver with 10+ years interstate container experience"
}
```

**Success Response (200 OK):**
```json
{
  "status": "success",
  "message": "Driver created successfully",
  "data": {
    "id": "drv-9988-uuid",
    "name": "Ramesh Sharma",
    "code": "DRV00045",
    "nameCode": "Ramesh Sharma (DRV00045)",
    "mobile": "9876543210",
    "licenseNumber": "DL0420230012345",
    "maritalStatusId": "Married",
    "clientId": 1024,
    "companyId": "2c166e08-1530-4cdb-9550-eb0676693b08",
    "createdAt": "2026-11-16T10:00:00.000Z"
  }
}
```

---

### 7.7 Add / Upsert Customer

**Method:** `POST`  
**Endpoint:** `/standardApi/addCustomer`  
**Content-Type:** `application/json`  
**Access Key:** `standardApi.addCustomer`  
**Prisma Master Tables:** `MST_CC_Customer`, `MST_CC_Customer_Group`, `MST_CC_BillingParty`

**Description & Dual-Mode Execution Logic:**  
An intelligent **UPSERT** customer onboarding endpoint:
1. **Existing Customer Match (`isNewCustomer: false`)**:
   - The UPSERT match condition is customer **`code` ONLY** (`code` or `customerCode`).
   - If an existing customer matches via `code`, the system updates the existing customer profile with all new master parameters (name, address, credit limit, PAN, contacts, GST details, customer addresses, etc.).
   - If the customer `name` is changed during update, the system verifies that the new name does not collide with another existing customer.
   - For **Billing Party**: Updates the existing linked Billing Party under this customer (or creates one if missing).
   - Returns `{ message: "Customer '...' (...) updated successfully.", isNewCustomer: false, isUpdated: true, data: { customer, billingParty } }`.
2. **New Customer Creation (`isNewCustomer: true`)**:
   - If no customer matches the provided `code` (or if `code` is omitted):
     - Automatically creates `MST_CC_Customer_Group` if `customerGroup` / `customerGroupCode` is provided and does not exist.
     - Creates the master customer profile in `MST_CC_Customer`, initializes portal user credentials, and saves billing rules.
     - Automatically creates the corresponding primary **Billing Party** (`MST_CC_BillingParty`) linked to the new customer.
     - Returns `{ message: "Customer and Billing Party created successfully", isNewCustomer: true, data: { customer, billingParty } }`.

**Key Validations & System Rules:**
- **UPSERT Match Condition:** Strictly matches existing customer by **`code` only** under `(clientId, companyId)`.
- **Category Multi-Value Handling:** If `category` (or `payCategory`, `categoryName`) arrives as an array (e.g. `["Paid", "Topay"]`), an array of objects, or a comma-separated string (e.g. `"Paid, Topay"`), the system automatically picks the **first** category value and resolves it against `CustPayCategory`.
- `name` is mandatory.
- `address1` is mandatory.
- `countryId` defaults automatically to `"India"` if not provided, ensuring mandatory foreign key constraints on `MST_CC_BillingParty` are satisfied.

**Supported Lookups & Master References:**
| Input Field | Target Master Table / Enum | Match Attributes | Default / Fallback |
| :--- | :--- | :--- | :--- |
| `companyType` / `companyTypeName` | `MST_GBL_GeneralCode` | `codeType: "CompanyIncorporationType"`, `codeValue`, `id` | If omitted, auto-assigns 1st record from `CompanyIncorporationType` |
| `category` / `payCategory` | `MST_GBL_GeneralCode` | `codeType: "CustPayCategory"`, `codeValue`, `id` | Picks 1st if multiple; If omitted, auto-assigns 1st record from `CustPayCategory` |
| `customerGroup` / `customerGroupCode` | `MST_CC_Customer_Group` | `code`, `customerGroup` | **Auto-created if not found** |
| `LOB` / `lob` | `MST_GBL_GeneralCode` | `codeType: "CustomerLOB"`, `codeValue`, `id` | If omitted, auto-assigns 1st record from `CustomerLOB` |
| `salesPerson` | `MST_ADM_User` | `name`, `userId`, `empCode` | `null` |
| `accountManager` | `MST_ADM_User` | `name`, `userId`, `empCode` | `null` |
| `country` | `MST_ADM_GEO_Country` | `name`, `code` | Defaults to `"India"` |
| `state` | `MST_ADM_GEO_State` | `name`, `code` | `null` |
| `city` | `MST_ADM_GEO_City` | `name` (filtered by state) | `null` |
| `postalCode` / `pincode` | `MST_OPS_GEO_PostalCode_Area`| `postalCode` | `null` |

**Request Payload:**
```json
{
  "name": "Hindustan Consumer Goods Ltd",
  "code": "CUST0045",
  "address1": "Consumer House, Sector 18",
  "address2": "Udyog Vihar Phase 4",
  "city": "Gurgaon",
  "state": "Haryana",
  "country": "India",
  "postalCode": "122015",
  "mobile": "9876543210",
  "email": "logistics@hcgl.com",
  "website": "https://www.hcgl.com",
  "companyType": "Corporate",
  "category": "Paid",
  "customerGroup": "FMCG Key Accounts",
  "customerGroupCode": "GRP-FMCG-01",
  "LOB": "Logistics",
  "salesPerson": "Uday Puri (U034)",
  "accountManager": "Akshit Chauhan (EMP002)",
  "panNo": "AAACH1234H",
  "tanNo": "MUMH12345U",
  "cin": "L15140MH1933PLC002030",
  "creditLimit": 1500000.0,
  "clientVendorCode": "HUL-CUST-300",
  "clientVendorRating": 5,
  "grRequired": true,
  "rateOnFirstGr": true,
  "billingDateManual": false,
  "blacklisted": false,
  "supplementaryBillWithoutMainBill": false,
  "isRateChartLocked": false,
  "isCNSAddAllowed": true,
  "orderBreakAllowed": false,
  "multiCNAllowed": false,
  "CNBreakAllowed": false,
  "contacts": [
    {
      "name": "Rajesh Kumar",
      "role": "Logistics Head",
      "email": "rajesh.k@hcgl.com",
      "phone": "9876543211"
    }
  ],
  "gstDetail": [
    {
      "gstNo": "06AAACH1234H1Z5",
      "state": "Haryana",
      "address": "Consumer House, Sector 18, Gurgaon"
    }
  ]
}
```

**Success Response (Case 1: New Customer Created - 200 OK):**
```json
{
  "status": "success",
  "message": "Customer and Billing Party created successfully",
  "isNewCustomer": true,
  "data": {
    "customer": {
      "id": "cust-uuid-4411",
      "name": "Hindustan Consumer Goods Ltd",
      "code": "CUST0045",
      "nameCode": "Hindustan Consumer Goods Ltd (CUST0045)",
      "customerGroupId": "grp-uuid-101",
      "creditLimit": 1500000.0
    },
    "billingParty": {
      "id": "bill-uuid-8822",
      "code": "CUST0045",
      "customerCode": "CUST0045",
      "name": "Hindustan Consumer Goods Ltd",
      "nameCode": "Hindustan Consumer Goods Ltd (CUST0045)",
      "customerId": "cust-uuid-4411",
      "gstRegistered": true,
      "gstNo": "06AAACH1234H1Z5",
      "contactPerson": "Rajesh Kumar"
    }
  }
}
```

**Success Response (Case 2: Existing Customer Reused, Billing Party Added - 200 OK):**
```json
{
  "status": "success",
  "message": "Existing Customer 'Hindustan Consumer Goods Ltd' (CUST0045) found. Billing Party created and linked successfully.",
  "isNewCustomer": false,
  "data": {
    "customer": {
      "id": "cust-uuid-4411",
      "name": "Hindustan Consumer Goods Ltd",
      "code": "CUST0045"
    },
    "billingParty": {
      "id": "bill-uuid-9933",
      "code": "BILL00012",
      "customerCode": "CUST0045",
      "name": "Hindustan Consumer Goods Ltd",
      "nameCode": "Hindustan Consumer Goods Ltd (BILL00012)",
      "customerId": "cust-uuid-4411",
      "gstRegistered": true,
      "gstNo": "06AAACH1234H1Z5",
      "contactPerson": "Rajesh Kumar"
    }
  }
}
```

---

### 7.8 Add / Upsert Item Master

**Method:** `POST`  
**Endpoint:** `/standardApi/addItem`  
**Content-Type:** `application/json`  
**Access Key:** `standardApi.addItem`  
**Prisma Master Table:** `MST_INV_Item`

**Description & Platform Rules:**  
Creates or updates master inventory records (`MST_INV_Item`) using **UPSERT** logic. The match condition for UPSERT is **`itemCode` ONLY**. If an item matching the provided `itemCode` exists, it preserves the existing `itemId` and updates technical parameters, pricing, and reorder levels. If no match exists, it generates a new `itemId` sequence and creates the item.

**Key Validations & System Rules:**
- **UPSERT Match Condition:** Strictly matches existing items by **`itemCode` only** under `(clientId, companyId)`.
  - **Match Found:** Updates the existing item in `MST_INV_Item`, verifying that the updated `itemName` does not collide with another item.
  - **No Match Found:** Creates a new item record in `MST_INV_Item`, verifying that `itemName` is unique across all existing items.
- `itemName` is mandatory.
- `itemCode` is mandatory.
- `itemType` is mandatory (resolved from General Code `ItemType`).
- **Enforced Platform Defaults:**
  - `goodsService` is strictly set to `"Goods"` (`goodsServiceId` resolved from `GoodsService`).
  - `purpose` is strictly set to `"Maintenance"` (`purposeId` resolved from `ItemPurpose`).
- **Auto-Generated Identifiers:**
  - `itemId`: Reuses existing `itemId` on update, or auto-generates sequential code prefixed with `ITEM` (e.g. `ITEM00001`) on creation.
  - `nameCode`: Formatted automatically as `${itemName} (${itemId})`.
- **Relational Hierarchy Validations:**
  - `itemSubGroup` must belong to `itemGroup` (if both passed; otherwise auto-assigns `itemGroupId` from the sub-group).
  - `model` must belong to `make` (if both passed; otherwise auto-assigns `makeId` from the model).
  - `workSubGroup` must belong to `workGroup` (if both passed; otherwise auto-assigns `workGroupId` from the sub-group).

**Supported Lookups & Master References:**
| Input Field | Target Master Table / Enum | Match Attributes | Default / Fallback |
| :--- | :--- | :--- | :--- |
| `itemType` / `itemTypeName` | `MST_GBL_GeneralCode` | `codeType: "ItemType"`, `codeValue` | **Mandatory** |
| `itemGroup` / `itemGroupCode` | `MST_INV_Item_Group` | `id`, `itemGroupCode`, `itemGroupName` | `null` |
| `itemSubGroup` / `itemSubGroupCode`| `MST_INV_Item_Sub_Group` | `id`, `itemSubGroupCode`, `itemSubGroupName` | Validated against `itemGroup` |
| `make` / `oem` | `MST_FLT_OEM` | `id`, `oemName` | `null` |
| `model` / `modelName` | `MST_FLT_Product_Model` | `id`, `modelNo`, `modelName` | Validated against `make` |
| `account` / `ledgerAccount` | `MST_ACT_AccountMaster` | `id`, `accountName` | `null` |
| `hsnSacCode` / `hsnCode` | `MST_INV_HsnCode` | `hsnSacCode` | `null` |
| `invTrackingMethod` | `MST_GBL_GeneralCode` | `codeType: "ItemInvTrackingMethod"`, `codeValue` | `null` (e.g. `FIFO`, `LIFO`) |
| `preferredVendor` | `MST_ACT_Vendor` | `id`, `code`, `name` | `null` |
| `workGroup` | `MST_FLT_Item_Work_Group` | `id`, `itemWorkGroupName` | `null` |
| `workSubGroup` | `MST_FLT_Item_Work_Sub_Group`| `id`, `itemWorkSubGroupName` | Validated against `workGroup` |
| `afterUse` | `MST_GBL_GeneralCode` | `codeType: "ItemAfterUse"`, `codeValue` | `null` (e.g. `Scrap`, `Retread`) |
| `metalType` | `MST_GBL_GeneralCode` | `codeType: "MetalType"`, `codeValue` | `null` (e.g. `Steel`, `Aluminum`) |
| `assetType` | `MST_GBL_GeneralCode` | `codeValue` | `null` |
| `depreciationMethod` | `MST_GBL_GeneralCode` | `codeType: "ItemFADepreciationMethod"`, `codeValue` | `null` (e.g. `SLM`, `WDV`) |
| `usedInItemCode` | `MST_INV_Item` | `itemCode`, `itemId`, `nameCode` | `null` |

**Request Payload:**
```json
{
  "itemName": "Corrugated Box 7 Ply Heavy Duty",
  "itemCode": "CB-7PLY-001",
  "itemType": "Packing Material",
  "itemGroup": "Packaging Materials",
  "itemSubGroup": "Boxes",
  "make": "Tata",
  "model": "Prima 5530",
  "account": "Packing Material Expense",
  "hsnSacCode": "48191010",
  "invTrackingMethod": "FIFO",
  "preferredVendor": "Shiv Shakti Logistics",
  "workGroup": "Body Work",
  "workSubGroup": "Box Repair",
  "afterUse": "Scrap",
  "metalType": "Steel",
  "assetType": "Current Asset",
  "depreciationMethod": "SLM",
  "usedInItemCode": "ITEM00001",
  "weightKg": 0.75,
  "volume": 1.2,
  "minStockLevel": 100,
  "maxStockLevel": 1000,
  "reorderLevel": 200,
  "reorderQty": 500,
  "leadTime": 7,
  "safetyStock": 50,
  "purchasePrice": 45.50,
  "vendorLeadTime": 5,
  "moq": 100,
  "warrantyPeriod": 12,
  "expectedLife": 24,
  "deadStockDays": 90,
  "MRP": 60.00,
  "openingRate": 40.00,
  "discount": 5.0,
  "expectedLifeKms": 50000,
  "expectedLifeMonths": 36,
  "ghu": false,
  "serialNumber": false,
  "invTracking": true,
  "isFixedAsset": false,
  "used": false,
  "returnable": false,
  "isActive": true,
  "description": "Primary heavy duty corrugated packing box 7 ply",
  "remarks": "Heavy duty corrugated packaging"
}
```

**Success Response (200 OK):**
```json
{
  "status": "success",
  "message": "Item added successfully",
  "data": {
    "id": "item-uuid-7722",
    "itemId": "ITEM00045",
    "itemCode": "CB-7PLY-001",
    "itemName": "Corrugated Box 7 Ply Heavy Duty",
    "nameCode": "Corrugated Box 7 Ply Heavy Duty (ITEM00045)",
    "goodsServiceId": "gs-uuid-goods",
    "purposeId": "purp-uuid-maint",
    "itemTypeId": "it-uuid-packing",
    "invTracking": true,
    "purchasePrice": 45.50,
    "MRP": 60.00,
    "clientId": 1024,
    "createdAt": "2026-11-16T10:00:00.000Z"
  }
}
```

---

### 7.9 Add GSRN (Goods Store Receipt Note)

**Method:** `POST`  
**Endpoint:** `/standardApi/addGSRN`  
**Content-Type:** `application/json`

**Description:**  
Ingests inward store goods receipt notes with line items, purchase taxes, and auto-approval into store inventory.

**Request Body**
```json
{
  "vendorName": "Apex Packaging Supplies",
  "branchName": "Gurgaon Hub",
  "storeName": "Main Central Store",
  "billNo": "INV-2026-9081",
  "billDate": "2026-10-08T00:00:00.000Z",
  "challanNo": "CH-1029",
  "challanDate": "2026-10-08T00:00:00.000Z",
  "receivedDate": "2026-10-09T10:00:00.000Z",
  "lines": [
    {
      "itemCode": "CB-7PLY-001",
      "receivedQty": 100,
      "rate": 45.0,
      "amountWithoutTax": 4500.0,
      "igst": 0.0,
      "cgst": 405.0,
      "sgst": 405.0,
      "amount": 5310.0,
      "itemStatus": "Available",
      "invStatus": "New",
      "serialNo": ["SN001", "SN002"],
      "make": "Tata",
      "remarks": "Fresh packaging stock"
    }
  ]
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "GSRN created and approved successfully",
  "data": {
    "gsrnNumber": "GSRN-2026-00412",
    "totalAmount": 5310.0,
    "status": "Approved"
  }
}
```

---

### 7.10 Add ISTN (Internal Stock Transfer Note)

**Method:** `POST`  
**Endpoint:** `/standardApi/addISTN`  
**Content-Type:** `application/json`

**Description:**  
Executes branch-to-branch and store-to-store stock transfers. When `autoDispatchReceive: true`, automatically marks dispatch and receipt into destination Available stock.

**Request Body**
```json
{
  "fromBranch": "Gurgaon Hub",
  "toBranch": "Delhi Hub",
  "fromStore": "Main Central Store",
  "toStore": "Transit Store",
  "submit": true,
  "autoDispatchReceive": true,
  "lines": [
    {
      "itemCode": "CB-7PLY-001",
      "quantity": 50,
      "stockStatus": "Available",
      "invStatus": "New",
      "remarks": "Stock transfer for packaging"
    }
  ]
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "ISTN created, dispatched and received successfully",
  "data": {
    "istnNumber": "ISTN-2026-00115",
    "transferredQuantity": 50,
    "status": "Received"
  }
}
```

---

### 7.11 Add / Upsert Vendor

**Method:** `POST`  
**Endpoint:** `/standardApi/addVendor`  
**Content-Type:** `multipart/form-data` or `application/json`  
**Access Key:** `standardApi.addVendor`  
**Prisma Master Table:** `MST_ACT_Vendor`

**Description:**  
Creates or updates transport vendor records (`MST_ACT_Vendor`) using **UPSERT** logic. The match condition for UPSERT is vendor **`code` ONLY** (`code` or `vendorCode`). If a vendor matching the provided vendor code exists for the current client and company, it automatically updates the vendor master fields, bank accounts, vendor branches, vendor classifications, and associated branches via `vendorService.updateVendor`. If no match exists (or if code is omitted), it creates a new vendor record.

**Key Validations & System Rules:**
- **UPSERT Match Condition:** Strictly matches existing vendors by vendor **`code` only** under `(clientId, companyId)`.
  - **Match Found:** Triggers `vendorService.updateVendor` to update the existing vendor, verifying that updated `panNo` or `name` does not collide with another vendor.
  - **No Match Found (or no code provided):** Triggers `vendorService.addVendor` to create a new vendor, enforcing uniqueness on `panNo` and `name` across active vendors.
- **Direct Approved Status:** Newly created and upserted vendors directly receive the **"Approved"** status (`codeType: "VendorStatus"`, `codeValue: "Approved"`). They bypass initial "Created" or pending approval workflow, allowing immediate operational and transactional usage.
- `name` is mandatory.
- `panNo` is mandatory (automatically trimmed and uppercased).
- **Code Generation Logic:**
  - If `code` or `vendorCode` is provided in the request body, `autoCodeGenerated: false` and the manual code is assigned.
  - If omitted, `autoCodeGenerated: true` and the system automatically generates a sequential vendor code (e.g. `VEN-0021`).
- **Multi-Type & Branch Network Mapping:**
  - `vendorTypes`: Array of strings, IDs, or objects. Resolved against `MST_GBL_GeneralCode` (`codeType: "VendorType"` or by `codeValue`). Creates junction records in `MST_ACT_Vendor_Type`.
  - `associatedBranches`: Array of branch names, codes, or IDs. Resolved against `MST_ADM_Branch`. Creates junction records in `MST_ACT_Vendor_Associated_Branch`.
- **Child Collections:**
  - `bankDetails`: Array of `{ bankName (General Code 'BankName'), accountNumber, ifscCode, branchName }` mapped to `MST_ACT_Vendor_Bank`.
  - `vendorBranches`: Array of `{ branchName, address, contactPerson, mobile, email, country, state, gstNo, gstVerified }` mapped to `MST_ACT_Vendor_Branch`.
- **File Uploads:** When submitted as `multipart/form-data`, file binaries in `files` and corresponding metadata in `documentsMeta` (JSON string) are uploaded to storage and linked to `MST_GBL_Document`.

**Supported Lookups & Master References:**
| Input Field | Target Master Table / Enum | Match Attributes | Default / Fallback |
| :--- | :--- | :--- | :--- |
| `vendorTypes` | `MST_GBL_GeneralCode` | `codeType: "VendorType"`, `codeValue`, `id` | `[]` |
| `associatedBranches` | `MST_ADM_Branch` | `id`, `branchName`, `branchCode`, `nameCode` | `[]` |
| `country` | `MST_ADM_GEO_Country` | `name`, `code` | `null` |
| `state` | `MST_ADM_GEO_State` | `name`, `code` | `null` |
| `city` | `MST_ADM_GEO_City` | `name` (filtered by state) | `null` |
| `postalCode` / `pincode` | `MST_OPS_GEO_PostalCode_Area`| `postalCode` | `null` |
| `vendorRating` / `rating` | `MST_GBL_GeneralCode` | `codeType: "VendorRating"`, `codeValue` | `null` (e.g. `5 Star`, `A Grade`) |
| `paymentTerm` | `MST_CC_PaymentTerm` | `id`, `name`, `code` | `null` |
| `accountLedger` | `MST_ACT_AccountMaster` | `id`, `accountName`, `accountLedgerName` | Auto-created if omitted |
| `branch` | `MST_ADM_Branch` | `id`, `branchName`, `branchCode` | `null` |
| `role` | `MST_GBL_Role` | `id`, `roleName` | `null` |

**Request Payload:**
```json
{
  "name": "Shiv Shakti Logistics",
  "code": "VEN-2026-0091",
  "panNo": "ABCDE1234F",
  "panHolderName": "Shiv Shakti Logistics Pvt Ltd",
  "panVerified": true,
  "tanNo": "DELA12345B",
  "tdsApplicable": true,
  "tdsCategory": "194C - Transport Contractors",
  "tdsRate": 1.0,
  "tdsStatus": true,
  "tdsExempted": false,
  "aadharPanLinked": true,
  "address1": "Transport Nagar, Sector 10",
  "address2": "Plot 24, Main Truck Parking Yard",
  "city": "Delhi",
  "state": "Delhi",
  "country": "India",
  "postalCode": "110033",
  "mobile": "9876543210",
  "email": "contact@shivshaktilogistics.com",
  "contactPerson": "Ramesh Kumar Sharma",
  "numberOfVehicles": 10,
  "vendorRating": "5 Star",
  "paymentTerm": "Net 30 Days",
  "accountLedger": "Sundry Creditors - Transporters",
  "branch": "Delhi Hub",
  "role": "Vendor Admin",
  "teamPassword": "Vendor@Secure123",
  "submit": true,
  "vendorTypes": [
    "Transporter",
    "Broker"
  ],
  "associatedBranches": [
    "Delhi Hub",
    "Gurgaon Hub"
  ],
  "bankDetails": [
    {
      "bankName": "State Bank of India",
      "accountNumber": "123456789012",
      "ifscCode": "SBIN0001234",
      "branchName": "Connaught Place New Delhi"
    }
  ],
  "vendorBranches": [
    {
      "branchName": "Mumbai Branch Office",
      "address": "Andheri East, MIDC Area",
      "contactPerson": "Suresh Sharma",
      "mobile": "9876543211",
      "email": "mumbai@shivshaktilogistics.com",
      "country": "India",
      "state": "Maharashtra",
      "gstNo": "27ABCDE1234F1Z5",
      "gstVerified": true
    }
  ]
}
```

**Success Response (200 OK):**
```json
{
  "status": "success",
  "message": "Vendor created successfully",
  "data": {
    "id": "ven-uuid-5511",
    "name": "Shiv Shakti Logistics",
    "code": "VEN-2026-0091",
    "nameCode": "Shiv Shakti Logistics (VEN-2026-0091)",
    "panNo": "ABCDE1234F",
    "contactPerson": "Ramesh Kumar Sharma",
    "mobile": "9876543210",
    "email": "contact@shivshaktilogistics.com",
    "autoCodeGenerated": false,
    "clientId": 1024,
    "companyId": "2c166e08-1530-4cdb-9550-eb0676693b08",
    "createdAt": "2026-11-16T10:00:00.000Z"
  }
}
```

---

### 7.12 Standard API Staging, Review & Resubmit (Queue Management)

For asynchronous/staged standard endpoints (e.g. `addBooking`, `addGSRN`, `addShipPoint`), requests are staged in `STD_API_Temp` with an immediate acknowledgement response containing `requestId` and status `PENDING`. Processing runs asynchronously in the background.

#### 7.12.1 Search Staged Records
- **Method:** `POST`
- **Endpoint:** `/standardApi/search-standardApiTemp`
- **Headers:** `Authorization: <token>`, `company: <companyUuid/code>`
- **Description:** Searches and paginates through queued/staged Standard API records with filtering on `status`, `apiName`, date ranges, etc.
- **Request Body (Optional filters):**
  ```json
  {
    "page": 1,
    "limit": 10,
    "filter": {
      "status": "FAILED"
    }
  }
  ```

#### 7.12.2 View Record Details
- **Method:** `POST`
- **Endpoint:** `/standardApi/details-standardApiTemp/:id`
- **Headers:** `Authorization: <token>`, `company: <companyUuid/code>`
- **Description:** Fetches the full JSON payload, error details, and status for a single staged record by UUID ID.

#### 7.12.3 Edit & Resubmit Staged Record
- **Method:** `PUT`
- **Endpoint:** `/standardApi/resubmit-standardApiTemp/:id`
- **Headers:** `Authorization: <token>`, `company: <companyUuid/code>`
- **Description:** Allows user/UI to correct payload fields for a `FAILED` or `PENDING` staged record and trigger non-blocking reprocessing.
- **Request Body (JSON format):**
  ```json
  {
    "billingPartyCode": "BP-001",
    "customerPRRef": "CORRECTED-REF-101",
    "consignorCode": "SHIP-001",
    "consigneeCode": "SHIP-002",
    "transportServiceName": "Transportation",
    "subServiceNames": ["FTL Transportation"]
  }
  ```
  *(Note: Can also pass `{ "payload": { ... } }`, or `{}` to retry with the existing saved payload).*
- **Success Response (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Record re-submitted and queued for processing",
    "data": {
      "requestId": "23106fc8-e1eb-4c80-ae4e-d982a8f55118",
      "apiName": "STANDARD_ADD_BOOKING",
      "status": "PENDING"
    }
  }
  ```

---

### 7.13 Add Tyre Information

**Method:** `POST`  
**Endpoint:** `/standardApi/addTyreInformation`  
**Access Key:** `standardApi.addTyreInformation`  
**Description:** Ingests on-wheel tyre fitment, inspection, replacement, or job sheet actions directly into Standard Temp (`STD_API_Temp`) and API Log (`SU_ApiLog`). Accepts single or batch payloads.

**Request Body (JSON format):**
```json
{
  "vehicleNumber": "DL8CX0598",
  "stencilNumber": "H2120664025",
  "fitmentDate": "2025-10-28T11:06:14.916Z",
  "tyreMake": "JK",
  "tyreModel": "JDE++",
  "tyreSize": "295/65 R20",
  "tyrePosition": "FL",
  "tyreNsd": "G1",
  "psi": 130,
  "location": "Delhi Hub",
  "jobSheetActions": "Inspection, Rotation, Replacement, Air top-up, Alignment, Mechanical issue, Excessive heat, pressure leakage",
  "totalKmTravelled": "3456 KM",
  "odometerReading": "45654 KM",
  "previousTyreDetails": {
    "stencilNumber": "H2120664020",
    "make": "Apollo",
    "model": "JDE++",
    "size": "295/65 R20",
    "nsd": "G2",
    "pressure": 125
  }
}
```

**Success Response (200 OK):**
```json
{
  "status": "success",
  "message": "Request accepted and queued for processing",
  "data": {
    "requestId": "5e13d942-8821-4f11-9a74-d45084931a29",
    "apiName": "STANDARD_ADD_TYRE_INFORMATION",
    "status": "PENDING",
    "message": "Request accepted and queued for processing"
  }
}
```

---

## 8. Third-Party & Telemetry Integrations

### 8.1 Add E-Way Bill

**Method:** `POST`  
**Endpoint:** `/public/ewayBill/add`  
**Headers:** `authkey: <publicEwayAuthKey>`, `Content-Type: application/json`

**Description:** Public gateway endpoint for automated GST E-Way bill ingestion.

**Request Body**
```json
{
  "data": {
    "ewayBillNo": "121098765432",
    "ewayBillDate": "2026-10-09 10:30:00",
    "validUpto": "2026-10-12 23:59:00",
    "docNo": "INV-9021",
    "docDate": "2026-10-09",
    "fromGstin": "07AAAAA0000A1Z5",
    "fromTrdName": "Jivonex Logistics Origin",
    "fromAddr1": "Plot 10, Industrial Area",
    "fromPlace": "Gurgaon",
    "fromPincode": "122002",
    "fromStateCode": "06",
    "toGstin": "27BBBBB0000B1Z6",
    "toTrdName": "Consignee Trading Hub",
    "toAddr1": "Andheri East",
    "toPlace": "Mumbai",
    "toPincode": "400069",
    "toStateCode": "27",
    "totalValue": 450000.0,
    "transporterId": "06ABCDE1234F1Z0",
    "transporterName": "Jivonex Logistics Ltd",
    "transDistance": 1400
  }
}
```

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "E-Way Bill added successfully",
  "data": {
    "ewayBillNo": "121098765432"
  }
}
```

---

### 8.2 Live Vehicle GPS Telemetry

**Method:** `GET`  
**Endpoint:** `/tracking/live`  
**Headers:** `Authorization: <token>`

**Description:** Returns live real-time telematics positions, speeds, ignition statuses, and summary metrics for all active fleet vehicles.

**Query Parameters**

| Parameter | Type | Description |
|---|---|---|
| `vehicleNumber` | string | Partial vehicle number filter |
| `gpsStatus` | string | `Running`, `Stopped`, `Idle` |
| `fleetTraffic` | string | Fleet traffic division filter |

**Success Response (200 OK)**
```json
{
  "status": "success",
  "message": "Live tracking",
  "data": {
    "summary": {
      "total": 3172,
      "withGPS": 2462,
      "running": 1120,
      "stopped": 980,
      "idle": 362
    },
    "vehicles": [
      {
        "vehicleNumber": "HR55AB8230",
        "latitude": 28.4595,
        "longitude": 77.0266,
        "speed": 54.2,
        "gpsStatus": "Running",
        "battery": 92,
        "location": "Near Manesar Toll Plaza, NH48",
        "lastUpdated": "2026-10-09T14:50:00.000Z"
      }
    ]
  }
}
```

---

### 8.3 Vehicle GPS Status

**Method:** `GET`  
**Endpoint:** `/tracking/vehicle/:vehicleNumber`  
**Headers:** `Authorization: <token>`

**Description:** Fetches current live coordinates and telemetry status for a specific vehicle.

---

### 8.4 Vehicle GPS History Trail

**Method:** `GET`  
**Endpoint:** `/tracking/history/:vehicleNumber`  
**Headers:** `Authorization: <token>`

**Description:** Fetches historical GPS trail coordinates between start and end timestamps.

---

### 8.5 Trip GPS Tracking

**Method:** `GET`  
**Endpoint:** `/tracking/trip/:tripId`  
**Headers:** `Authorization: <token>`

**Description:** Retrieves GPS breadcrumb route and route compliance for a specific trip.

---

## 9. Important Architecture & Integration Notes

1. **Tenant Separation:** All standard business and AI requests must supply `company: Jivonex` in the request header (or Company UUID).
2. **Standard API Human-Readable Philosophy:** In `/standardApi/*` calls, pass entity codes and human-readable names (`customerCode`, `vehicleTypeName`, `storeName`, `branchName`). The platform resolves UUIDs and handles relational integrity automatically.
3. **AI Fallback & Resilience:** All AI OCR and Computer Vision endpoints feature automatic circuit fallback. If primary models return transient errors, fallback pipelines process the request automatically.
4. **Audit Logging:** Every AI and Standard API request is logged for full auditability with payload, status, latency, and error tracing in `SU_AI_ApiLog` and `SU_ApiLog`.
5. **Rate Limiting & Safety:** Sensitive endpoints (OTP generation, file upload, public E-Way bill endpoints) have strict rate limiting enabled to prevent denial-of-service abuse.

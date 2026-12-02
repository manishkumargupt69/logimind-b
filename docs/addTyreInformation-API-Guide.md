# Add Tyre Information — API Documentation

---

## Step 1 — Login

**Endpoint:**
```
POST /auth/login
```

**Headers:**
```
Content-Type: application/json
```

**Request Body:**
```json
{
  "userId": "jktyre@gmail.com",
  "password": "jktyre@123"
}
```

**Response:**
```json
{
  "status": "success",
  "data": {
    "userData": {
      "id": "uuid",
      "name": "JK Tyre",
      "userId": "jktyre@gmail.com"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

> Copy the value of `data.token` from the response — this will be used in the next step.

---

## Step 2 — Add Tyre Information

**Endpoint:**
```
POST /standardApi/addTyreInformation
```

**Headers:**
```
Content-Type: application/json
Authorization: <token from Step 1>
company: <companyId>
```

**Request Body:**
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
  "jobSheetActions": "Inspection",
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

**Fields:**

| Field | Type | Description |
|---|---|---|
| `vehicleNumber` | string | Vehicle registration number |
| `stencilNumber` | string | Tyre stencil / serial number |
| `fitmentDate` | ISO date-time | Date and time of tyre fitment |
| `tyreMake` | string | Tyre brand (e.g. JK, Apollo, Ceat) |
| `tyreModel` | string | Tyre model name |
| `tyreSize` | string | Tyre size (e.g. `295/65 R20`) |
| `tyrePosition` | string | Wheel position: `FL`, `FR`, `DLI`, `DLO`, etc. |
| `tyreNsd` | string | NSD grade: `G1`, `G2`, `G3`, `G4` |
| `psi` | number | Tyre air pressure in PSI |
| `location` | string | Hub / location name |
| `jobSheetActions` | string | `Inspection`, `Rotation`, `Replacement`, `Air top-up`, `Alignment`, `Mechanical issue`, `Excessive heat`, `pressure leakage` |
| `totalKmTravelled` | string | Lifetime KM of tyre (e.g. `3456 KM`) |
| `odometerReading` | string | Vehicle odometer reading (e.g. `45654 KM`) |
| `previousTyreDetails` | object | Old tyre details (applicable for Replacement action) |

**`previousTyreDetails` fields:**

| Field | Type | Description |
|---|---|---|
| `stencilNumber` | string | Old tyre stencil number |
| `make` | string | Old tyre brand |
| `model` | string | Old tyre model |
| `size` | string | Old tyre size |
| `nsd` | string | Old tyre NSD grade |
| `pressure` | number | Old tyre pressure in PSI |

**Response:**
```json
{
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "apiName": "STANDARD_ADD_TYRE_INFORMATION",
  "status": "PENDING",
  "message": "Request accepted and queued for processing"
}
```

---

## Batch Request (Multiple Records)

Pass an array in the request body to submit multiple tyre records in one call:

```json
[
  {
    "vehicleNumber": "DL8CX0598",
    "stencilNumber": "H2120664025",
    "tyreMake": "JK",
    "tyrePosition": "FL"
  },
  {
    "vehicleNumber": "MH12AB3456",
    "stencilNumber": "H2120664026",
    "tyreMake": "Apollo",
    "tyrePosition": "FR"
  }
]
```

---

## Error Codes

| HTTP Code | Meaning |
|---|---|
| `401` | Token missing or expired — login again |
| `403` | Access not assigned for this API |
| `400` | Invalid or missing fields in request body |
| `500` | Server error |

function buildHappayRow(happay, req) {
    const advType = req.advanceType?.advanceType?.codeValue || "";
    const advReason = req.advancePurpose?.subAdvType || "";
    const approvedAmount = req.approvedAmount || req.advanceAmount || 0;
    const reason = req.advanceRequestNo
        ? `${req.vehicleNumber} - ${req.advanceRequestNo} - ${advType} - ${advReason} - ${approvedAmount} - ${req.createdBy}`
        : "";

    return {
        "User ID": happay.userId || "",
        "First Name": happay.firstName || "",
        "Middle Name": happay.middleName || "",
        "Last Name": happay.lastName || "",
        "Email ID": happay.emailId || "",
        "Mobile Number": happay.mobileNumber || "",
        "Wallet ID": happay.walletId || "",
        "Wallet Type": happay.walletType || "",
        "IFSC": happay.ifsc || "",
        "Bank Account Number": happay.bankAccountNumber || "",
        "User Card Kit ID": happay.userCardKitId || "",
        "Vehicle No": happay.vehicleNo || "",
        "Phone Number": happay.phoneNumber || "",
        "Amount": approvedAmount,
        "Balance": approvedAmount - (req.disburseAmount || 0),
        "Disburse Amount": "",
        "Reason": reason,
    };
}

function buildHsdRow(req) {
    return {
        "Advance Request No": req.advanceRequestNo,
        "Vehicle No": req.vehicleNumber,
        "Driver Name": req.driverName || "",
        "Driver Mobile": req.driverMobile || "",
        "HSD Litres": parseFloat(((req.hsdLtr || 0) - (req.givenDiesel || 0)).toFixed(2)),
        "Amount": req.balanceAmount || 0,
        "Disbursed HSD Litres": "",
    };
}

module.exports = {
    buildHappayRow,
    buildHsdRow,
};

const AI_FOLDER_NAMES = Object.freeze({
    SAATHI_APP: "SaathiApp",
    CHALLAN_GENERATION: "ChallanGeneration",
    CHALLAN_OWNER_BROKER_DOC: "ChallanOwnerBrokerDoc",
    CONVEYANCE_EXPENSE: "ConveyanceExpense",
    FM_DOCUMENTS: "FMDocuments",
    FOB_DOCUMENTS: "FOBDocuments",
    VENDOR_MASTER: "VendorMaster",
    HUB_APP: "HUBApp",
    FOD_DOCUMENTS: "FODDocuments",
});

const AI_FOLDER_NAME_VALUES = Object.freeze(Object.values(AI_FOLDER_NAMES));

module.exports = {
    AI_FOLDER_NAMES,
    AI_FOLDER_NAME_VALUES,
};

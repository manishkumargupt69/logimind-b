function mapBranchTypes(branchTypes = []) {
    return {
        create: branchTypes.map((typeId) => ({ typeId })),
    };
}

function mapBranchTypesForUpdate(branchTypes = []) {
    return {
        deleteMany: {},
        ...mapBranchTypes(branchTypes),
    };
}

module.exports = {
    mapBranchTypes,
    mapBranchTypesForUpdate,
};

const roleComponentService = {};
const AppError = require('../../../../shared/errors/AppError');
const logger = require("../../../../shared/logging/winstonLogger")('[RoleComponentService]');

async function buildComponentTree(flatComponents) {
    const idToNodeMap = new Map();
    const rootNodes = [];

    // Step 1: Map each component to a node
    for (const component of flatComponents) {
        const node = {
            id: component.id,
            componentName: component.componentName,
            moduleName: component.moduleName,
            componentType: component.componentType,
            description: component.description,
            routeLink: component.routeLink,
            icon: component.icon,
            orderNo: component.orderNo || 0,
            parentId: component.parentId,
            availableActions: component.availableActions || [],
            assignedActions: component.assignedActions || [],
            hasAccess: (component.assignedActions || []).length > 0,

            children: []
        };
        idToNodeMap.set(component.id, node);
    }

    // Step 2: Build the tree
    for (const component of flatComponents) {
        const currentNode = idToNodeMap.get(component.id);
        const parentId = component.parentId;

        if (parentId && idToNodeMap.has(parentId)) {
            idToNodeMap.get(parentId).children.push(currentNode);
        } else {
            rootNodes.push(currentNode);
        }
    }

    // Step 3: Sort each level of the tree
    function sortByOrder(nodes) {
        nodes.sort((a, b) => a.orderNo - b.orderNo);
        for (const node of nodes) {
            if (node.children?.length) {
                sortByOrder(node.children);
            }
        }
    }

    sortByOrder(rootNodes);
    return rootNodes;
}

roleComponentService.getRoleComponents = async (prisma, roleId, grantingRoleId) => {
    try {
        const availableActionMap = {};

        if (grantingRoleId) {
            const grantingPermissions = await prisma.MST_GBL_Role_Menu.findMany({
                where: { roleId: grantingRoleId, hasAccess: true },
                select: { componentId: true, action: true }
            });

            for (const grantingPermission of grantingPermissions) {
                if (!availableActionMap[grantingPermission.componentId]) availableActionMap[grantingPermission.componentId] = [];
                availableActionMap[grantingPermission.componentId].push(grantingPermission.action);
            }
        } else {
            const defaultPermissions = await prisma.MST_GBL_Menu_Permission.findMany({
                select: { componentId: true, action: true }
            });

            for (const defaultPermission of defaultPermissions) {
                if (!availableActionMap[defaultPermission.componentId]) availableActionMap[defaultPermission.componentId] = [];
                availableActionMap[defaultPermission.componentId].push(defaultPermission.action);
            }
        }

        const relevantComponentIds = new Set(Object.keys(availableActionMap));

        // Recursive — sab levels ke children fetch karo
        async function fetchChildrenRecursive(parentIds) {
            const children = await prisma.MST_GBL_Menu.findMany({
                where: { parentId: { in: [...parentIds] } },
                select: { id: true }
            });
            if (children.length > 0) {
                const newIds = children.map(child => child.id).filter(id => !relevantComponentIds.has(id));
                newIds.forEach(id => relevantComponentIds.add(id));
                if (newIds.length > 0) await fetchChildrenRecursive(newIds);
            }
        }

        await fetchChildrenRecursive([...relevantComponentIds]);

        const allRelevantIds = [...relevantComponentIds];

        const assignedActionMap = {};
        if (roleId && allRelevantIds.length > 0) {
            const roleComponents = await prisma.MST_GBL_Role_Menu.findMany({
                where: {
                    roleId,
                    hasAccess: true,
                    componentId: { in: allRelevantIds }
                },
                select: { componentId: true, action: true }
            });

            for (const roleComponent of roleComponents) {
                if (!assignedActionMap[roleComponent.componentId]) assignedActionMap[roleComponent.componentId] = [];
                assignedActionMap[roleComponent.componentId].push(roleComponent.action);
            }
        }

        const allComponents = await prisma.MST_GBL_Menu.findMany({
            where: { id: { in: allRelevantIds } },
            select: {
                id: true,
                componentName: true,
                moduleName: true,
                componentType: true,
                description: true,
                routeLink: true,
                icon: true,
                orderNo: true,
                parentId: true
            },
            orderBy: { orderNo: 'asc' }
        });

        // Parent ki availableActions inherit karo children ke liye
        const componentParentMap = {};
        for (const component of allComponents) {
            if (component.parentId) componentParentMap[component.id] = component.parentId;
        }

        function getAvailableActions(componentId) {
            if (availableActionMap[componentId]) return availableActionMap[componentId];
            const parentId = componentParentMap[componentId];
            if (parentId) return getAvailableActions(parentId);
            return [];
        }

        const enrichedComponents = allComponents.map((component) => {
            const available = getAvailableActions(component.id);
            return {
                ...component,
                availableActions: available,
                assignedActions: (assignedActionMap[component.id] || []).filter(
                    action => available.includes(action)
                )
            };
        });

        return await buildComponentTree(enrichedComponents);
    } catch (err) {
        logger.error(`Error fetching role components: ${err.message}`);
        throw err;
    }
};

roleComponentService.saveRoleComponent = async (prisma, roleComponentPayload, userInfo) => {
    const { roleId, components } = roleComponentPayload;
    const grantingRoleId = userInfo.grantingRoleId; // header se aayega

    const runSave = async (tx) => {
        const actingRoleName = String(userInfo?.role || '').trim().toLowerCase();
        if (actingRoleName === 'client admin') {
            const targetRole = await tx.MST_GBL_Role.findUnique({
                where: { id: roleId },
                select: { roleName: true }
            });
            const targetRoleName = String(targetRole?.roleName || '').trim().toLowerCase();
            if (targetRoleName === 'client admin') {
                throw AppError.forbidden('You can not perform this action');
            }
        }

        // Validate — "you can only give what you have" (Super Admin ke liye skip)
        if (grantingRoleId) {
            const grantingPermissions = await tx.MST_GBL_Role_Menu.findMany({
                where: { roleId: grantingRoleId, hasAccess: true },
                select: { componentId: true, action: true }
            });

            const grantingSet = new Set(
                grantingPermissions.map(grantingPermission => `${grantingPermission.componentId}:${grantingPermission.action}`)
            );

            // Recursive children fetch
            async function addChildrenToGrantingSet(parentIds, actionsMap) {
                const children = await tx.MST_GBL_Menu.findMany({
                    where: { parentId: { in: parentIds } },
                    select: { id: true, parentId: true }
                });

                if (children.length === 0) return;

                const nextParentIds = [];
                for (const child of children) {
                    const parentActions = actionsMap[child.parentId] || [];
                    for (const action of parentActions) {
                        grantingSet.add(`${child.id}:${action}`);
                    }
                    // Child ki actions = parent ki actions (inherit)
                    actionsMap[child.id] = actionsMap[child.parentId] || [];
                    nextParentIds.push(child.id);
                }

                await addChildrenToGrantingSet(nextParentIds, actionsMap);
            }

            // actionsMap build karo — componentId → actions[]
            const actionsMap = {};
            for (const grantingPermission of grantingPermissions) {
                if (!actionsMap[grantingPermission.componentId]) actionsMap[grantingPermission.componentId] = [];
                actionsMap[grantingPermission.componentId].push(grantingPermission.action);
            }

            const grantingComponentIds = Object.keys(actionsMap);
            await addChildrenToGrantingSet(grantingComponentIds, actionsMap);

            for (const component of components) {
                for (const action of component.actions) {
                    if (!grantingSet.has(`${component.componentId}:${action}`)) {
                        throw AppError.forbidden(`Permission escalation blocked: "${action}" on "${component.componentId}" not allowed.`);
                    }
                }
            }
        }

        await tx.MST_GBL_Role_Menu.deleteMany({ where: { roleId } });

        const selectedComponentIds = components.map(component => component.componentId);

        const allComponents = await tx.MST_GBL_Menu.findMany({
            where: {
                OR: [
                    { id: { in: selectedComponentIds } },
                    { parentId: { in: selectedComponentIds } }
                ]
            },
            select: { id: true, parentId: true }
        });

        const parentToChildren = new Map();
        const childToParent = new Map();

        for (const component of allComponents) {
            if (component.parentId) {
                if (!parentToChildren.has(component.parentId)) parentToChildren.set(component.parentId, []);
                parentToChildren.get(component.parentId).push(component.id);
                childToParent.set(component.id, component.parentId);
            }
        }

        for (const selectedId of selectedComponentIds) {
            const parentId = childToParent.get(selectedId);
            const childIds = parentToChildren.get(selectedId) || [];

            if (parentId && selectedComponentIds.includes(parentId)) {
                throw AppError.badRequest(`Conflict: Component ${selectedId} and its parent ${parentId} cannot both be selected.`);
            }
            for (const childId of childIds) {
                if (selectedComponentIds.includes(childId)) {
                    throw AppError.badRequest(`Conflict: Component ${selectedId} and its child ${childId} cannot both be selected.`);
                }
            }
        }

        const newMappings = [];
        for (const component of components) {
            for (const action of component.actions) {
                newMappings.push({
                    roleId,
                    componentId: component.componentId,
                    action,
                    hasAccess: true,
                    grantedByRoleId: grantingRoleId || null,
                    clientId: userInfo.clientId,
                    createdByRole: userInfo.role,
                    createdById: userInfo.id,
                    createdBy: userInfo.name
                });
            }
        }

        return await tx.MST_GBL_Role_Menu.createMany({ data: newMappings });
    };

    if (typeof prisma?.$transaction === 'function') {
        return prisma.$transaction(runSave);
    }

    return runSave(prisma);
};

module.exports = roleComponentService;


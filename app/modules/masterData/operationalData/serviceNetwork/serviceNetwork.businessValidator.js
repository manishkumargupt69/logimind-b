'use strict'

const GEO_TYPE_MODEL_MAP = {
  City: { model: 'MST_ADM_GEO_City', field: 'name' }
};
 
async function validateServiceNetworkBusinessRows(rows, context, prisma) {
  const { clientId, companyId } = context;
 
  const serviceIds = [...new Set(rows.map(r => r.data.serviceId).filter(Boolean))];
  const services = await prisma.MST_OPS_Service.findMany({
    where: { id: { in: serviceIds } },
    select: { id: true, nameCode: true }
  });
  const serviceById = new Map(services.map(s => [s.id, s]));
 
  for (const row of rows) {
    row.errors = row.errors || [];
 
    const service = row.data.serviceId ? serviceById.get(row.data.serviceId) : null;
    if (!service) {
      row.errors.push('Main Service could not be resolved');
      continue;
    }
 
    const serviceDisplayName = service.nameCode.replace(/\s*\([^)]*\)\s*$/, '').trim();
    row.data.name = `${row.data.fromGeoName} to ${row.data.toGeoName} - ${serviceDisplayName}`.trim();
  }
 
  const rowsByGeoType = new Map();
  for (const row of rows) {
    const geoType = row.data.geoType?.trim();
    if (!geoType) continue; // structural validation should already require this
    if (!rowsByGeoType.has(geoType)) rowsByGeoType.set(geoType, []);
    rowsByGeoType.get(geoType).push(row);
  }
 
  for (const [geoType, geoRows] of rowsByGeoType) {
    const mapping = GEO_TYPE_MODEL_MAP[geoType];
    if (!mapping) {
      for (const row of geoRows) {
        row.errors.push(`Geo Type "${geoType}" is not yet supported for From/To Location validation`);
      }
      continue;
    }
 
    const names = new Set();
    geoRows.forEach(r => {
      if (r.data.fromGeoName) names.add(r.data.fromGeoName.trim());
      if (r.data.toGeoName) names.add(r.data.toGeoName.trim());
    });
 
    const records = await prisma[mapping.model].findMany({
      where: { [mapping.field]: { in: [...names] }, deleted: false },
      select: { [mapping.field]: true }
    });
    const validNames = new Set(records.map(r => r[mapping.field]));
 
    for (const row of geoRows) {
      const from = row.data.fromGeoName?.trim();
      const to = row.data.toGeoName?.trim();
      if (from && !validNames.has(from)) {
        row.errors.push(`From Location "${from}" not found for Geo Type "${geoType}"`);
      }
      if (to && !validNames.has(to)) {
        row.errors.push(`To Location "${to}" not found for Geo Type "${geoType}"`);
      }
    }
  }
 
  // --- In-file duplicate check ---
  const seenNames = new Map(); // name -> first row index that used it
  rows.forEach((row, idx) => {
    const name = row.data.name;
    if (!name) return; // already errored above
    if (seenNames.has(name)) {
      row.errors.push(`Duplicate Network Name "${name}" also appears on row ${seenNames.get(name) + 1}`);
    } else {
      seenNames.set(name, idx);
    }
  });
 
  // --- Existing-in-DB duplicate check ---
  const candidateNames = rows.map(r => r.data.name).filter(Boolean);
  if (candidateNames.length > 0) {
    const existing = await prisma.MST_OPS_Service_Network.findMany({
      where: {
        name: { in: candidateNames },
        clientId,
        companyId,
        deleted: false
      },
      select: { name: true }
    });
    const existingNames = new Set(existing.map(e => e.name));
 
    for (const row of rows) {
      if (row.data.name && existingNames.has(row.data.name)) {
        row.errors.push(`Service Network "${row.data.name}" already exists`);
      }
    }
  }
 
  return rows;
}
 
module.exports = { validateServiceNetworkBusinessRows };
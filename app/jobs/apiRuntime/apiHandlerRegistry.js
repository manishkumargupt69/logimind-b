const FetchApmlGpsDataJob = require('../gps/fetchApmlGpsData.job');
const FetchApmlVehiclesWithoutChallanJob = require('../gps/fetchApmlVehiclesWithoutChallan.job');
const FetchDgfcGpsDataJob = require('../gps/fetchDgfcGpsData.job');
const FetchCfrEventJob = require('../operation/fetchCfrEvent.job');

const handlers = {
    'gps.apml.latest.sync': {
        supportsSchedule: true,
        supportsManualTrigger: true,
        execute: async (context) => FetchApmlGpsDataJob.exec(context),
    },
    'gps.apml.vehicles.without.challan.sync': {
        supportsSchedule: true,
        supportsManualTrigger: true,
        execute: async (context) => FetchApmlVehiclesWithoutChallanJob.exec(context),
    },
    'gps.GetOwnVehiclesRunningWithoutChallan': {
        supportsSchedule: true,
        supportsManualTrigger: true,
        execute: async (context) => FetchApmlVehiclesWithoutChallanJob.exec(context),
    },
    'gps.dgfc.latest.sync': {
        supportsSchedule: true,
        supportsManualTrigger: true,
        execute: async (context) => FetchDgfcGpsDataJob.exec(context),
    },
    'ops.cfr.event.sync': {
        supportsSchedule: true,
        supportsManualTrigger: true,
        execute: async (context) => FetchCfrEventJob.exec(context),
    },
    'ai.extract.tyre.number': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.detect.person.with.logo.and.uniform': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.extract.container.number': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.recognize.license.plate': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.check.duplicate.image': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.bulk.save.folder.embeddings': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.bulk.update.folder.image.metadata': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.validate.number.plate.with.human.detect': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'ai.classify.document': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'fleet.jobOrder.inventory.sync': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
    'fleet.jobOrder.insert.sync': {
        supportsSchedule: false,
        supportsManualTrigger: false,
        execute: null,
    },
};

module.exports.getApiHandler = (handlerKey) => handlers[handlerKey]?.execute || null;
module.exports.getApiHandlerMeta = (handlerKey) => handlers[handlerKey] || null;

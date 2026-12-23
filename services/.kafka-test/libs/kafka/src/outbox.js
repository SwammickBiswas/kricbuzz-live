"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.relayBatch = relayBatch;
const kafka_service_1 = require("./kafka.service");
// Run one relay for the local cluster. A crash after send can redeliver the same id.
async function relayBatch(kafka, read, markPublished) {
    const rows = await read();
    for (const row of rows) {
        await kafka.publish(kafka_service_1.envelope.parse({ ...row, createdAt: row.createdAt.toISOString() }));
        await markPublished(row.id);
    }
    return rows.length;
}

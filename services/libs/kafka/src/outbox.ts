import { KafkaService, envelope } from './kafka.service';

interface Row {
  id: string;
  topic: string;
  key: string;
  payload: unknown;
  createdAt: Date;
}

// Run one relay for the local cluster. A crash after send can redeliver the same id.
export async function relayBatch(
  kafka: KafkaService,
  read: () => Promise<Row[]>,
  markPublished: (id: string) => Promise<unknown>,
) {
  const rows = await read();
  for (const row of rows) {
    await kafka.publish(
      envelope.parse({ ...row, createdAt: row.createdAt.toISOString() }),
    );
    await markPublished(row.id);
  }
  return rows.length;
}

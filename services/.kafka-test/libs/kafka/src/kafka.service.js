"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KafkaService = exports.envelope = exports.topics = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const kafkajs_1 = require("kafkajs");
const zod_1 = require("zod");
exports.topics = [
    'match.ball.created',
    'match.over.completed',
    'match.innings.completed',
    'match.completed',
    'ai.commentary.generated',
    'ai.summary.generated',
    'prediction.scored',
    'leaderboard.updated',
    'chat.message.approved',
    'notification.wicket',
    'kricbuzz.smoke',
    'kricbuzz.dlq',
];
exports.envelope = zod_1.z.object({
    id: zod_1.z.string().min(1),
    key: zod_1.z.string().min(1),
    topic: zod_1.z.enum(exports.topics),
    payload: zod_1.z.json(),
    createdAt: zod_1.z.iso.datetime(),
});
let KafkaService = class KafkaService {
    kafka;
    producer;
    connection;
    consumers = new Map();
    constructor(config) {
        const brokers = config
            .getOrThrow('KAFKA_BROKERS')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        if (!brokers.length)
            throw new Error('Missing Kafka brokers');
        this.kafka = new kafkajs_1.Kafka({
            brokers,
            clientId: config.get('KAFKA_CLIENT_ID') ?? 'kricbuzz',
            connectionTimeout: Number(config.get('KAFKA_CONNECTION_TIMEOUT') ?? 10000),
            requestTimeout: Number(config.get('KAFKA_REQUEST_TIMEOUT') ?? 30000),
            retry: { retries: Number(config.get('KAFKA_RETRIES') ?? 5) },
        });
        this.producer = this.kafka.producer({
            allowAutoTopicCreation: false,
            maxInFlightRequests: 1,
            createPartitioner: kafkajs_1.Partitioners.DefaultPartitioner,
        });
    }
    // Run once per development cluster, not on each HTTP request.
    async provisionLocal() {
        const admin = this.kafka.admin();
        try {
            await admin.connect();
            return await admin.createTopics({
                waitForLeaders: true,
                topics: exports.topics.map((topic) => ({
                    topic,
                    numPartitions: 3,
                    replicationFactor: 1,
                })),
            });
        }
        finally {
            await admin.disconnect();
        }
    }
    async publish(input) {
        const event = exports.envelope.parse(input);
        this.connection ??= this.producer.connect().catch((error) => {
            this.connection = undefined;
            throw error;
        });
        await this.connection;
        await this.producer.send({
            topic: event.topic,
            acks: -1,
            messages: [{ key: event.key, value: JSON.stringify(event) }],
        });
    }
    async subscribe(groupId, names, handle) {
        if (this.consumers.has(groupId))
            throw new Error('Register all topics for a group together');
        const consumer = this.kafka.consumer({
            groupId,
            allowAutoTopicCreation: false,
        });
        this.consumers.set(groupId, consumer);
        try {
            await consumer.connect();
            await consumer.subscribe({ topics: names, fromBeginning: true });
            await consumer.run({
                eachMessage: async (ctx) => {
                    const { topic, partition, message, heartbeat } = ctx;
                    const raw = message.value?.toString() ?? '';
                    let lastError;
                    for (let attempt = 0; attempt < 3; attempt++) {
                        try {
                            const event = exports.envelope.parse(JSON.parse(raw));
                            if (event.topic !== topic ||
                                event.key !== message.key?.toString()) {
                                throw new Error('Event routing mismatch');
                            }
                            await handle(event, ctx);
                            return;
                        }
                        catch (error) {
                            lastError = error;
                            if (attempt < 2) {
                                await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
                                await heartbeat();
                            }
                        }
                    }
                    if (topic === 'kricbuzz.dlq')
                        throw lastError;
                    // Offset is only eligible for commit after the dead letter is acknowledged.
                    await this.publish({
                        id: [topic, partition, message.offset].join(':') + ':' + groupId,
                        topic: 'kricbuzz.dlq',
                        key: message.key?.toString() || topic,
                        createdAt: new Date().toISOString(),
                        payload: {
                            groupId,
                            topic,
                            partition,
                            offset: message.offset,
                            raw,
                            reason: lastError instanceof Error ? lastError.name : 'HandlerFailure',
                        },
                    });
                },
            });
        }
        catch (error) {
            this.consumers.delete(groupId);
            await consumer.disconnect();
            throw error;
        }
    }
    async onModuleDestroy() {
        await Promise.allSettled([...this.consumers.values()].map((c) => c.disconnect()));
        if (this.connection)
            await this.producer.disconnect();
    }
};
exports.KafkaService = KafkaService;
exports.KafkaService = KafkaService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], KafkaService);

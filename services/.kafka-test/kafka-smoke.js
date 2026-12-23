"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const config_1 = require("@nestjs/config");
const src_1 = require("./libs/kafka/src");
let SmokeModule = class SmokeModule {
};
SmokeModule = __decorate([
    (0, common_1.Module)({ imports: [config_1.ConfigModule.forRoot({ isGlobal: true }), src_1.KafkaModule] })
], SmokeModule);
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(SmokeModule);
    const kafka = app.get(src_1.KafkaService);
    let timer;
    try {
        await kafka.provisionLocal();
        const id = (0, node_crypto_1.randomUUID)();
        let done;
        const received = new Promise(resolve => { done = resolve; });
        await kafka.subscribe('smoke-' + id, ['kricbuzz.smoke'], async (event) => {
            if (event.id === id && event.payload === 'ping')
                done();
        });
        await kafka.publish({ id, topic: 'kricbuzz.smoke', key: 'demo',
            payload: 'ping', createdAt: new Date().toISOString() });
        await Promise.race([received, new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('No matching Kafka event in 30s')), 30000);
            })]);
        console.log('PASS Kafka round trip', id);
    }
    finally {
        clearTimeout(timer);
        await app.close();
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { KafkaService, relayBatch } = require('./.kafka-test/libs/kafka/src');
const event = { id:'1', key:'demo', topic:'kricbuzz.smoke', createdAt:new Date().toISOString(), payload:{ seq:1 } };
test('retry, dead letter, and message key', async () => {
  const service = new KafkaService({get:()=>undefined,getOrThrow:()=> 'localhost:9092'});
  const sends = [];
  let receive;
  const noop = async()=>{};
  service.producer = {connect:noop,disconnect:noop,send: async message=>sends.push(message)};
  service.kafka.consumer = ()=>({ connect:noop, subscribe:noop, disconnect:noop,
    run:async opts=>{receive=opts.eachMessage;} });
  let calls=0;
  await service.subscribe('test',[event.topic],async()=>{calls++; throw new Error('test');});
  await receive({topic:event.topic,partition:0,heartbeat:noop,message:{
    key:Buffer.from('demo'),offset:'100',value:Buffer.from(JSON.stringify(event))}});
  assert.equal(calls,3);
  assert.equal(sends[0].topic,'kricbuzz.dlq');
  assert.equal(sends[0].messages[0].key,'demo');
  await service.onModuleDestroy();
});
test('failed publish leaves outbox pending', async()=>{
  let marked=false;
  await assert.rejects(relayBatch({publish:async()=>{throw new Error('offline');}},
    async()=>[{...event,createdAt:new Date()}],async()=>{marked=true;}),/offline/);
  assert.equal(marked,false);
});

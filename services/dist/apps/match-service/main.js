/******/ (() => { // webpackBootstrap
/******/ 	"use strict";
/******/ 	var __webpack_modules__ = ({

/***/ "./apps/match-service/src/live-match.ts"
/*!**********************************************!*\
  !*** ./apps/match-service/src/live-match.ts ***!
  \**********************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var _a, _b, _c, _d;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.LiveMatchModule = exports.MatchEvents = exports.MatchWriter = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const database_1 = __webpack_require__(/*! @app/database */ "./libs/database/src/index.ts");
const kafka_1 = __webpack_require__(/*! @app/kafka */ "./libs/kafka/src/index.ts");
const cricket_engine_1 = __webpack_require__(/*! @app/cricket-engine */ "./libs/cricket-engine/src/index.ts");
function team(name) {
    const players = Array.from({ length: 11 }, (_, i) => name + '-' + (i + 1));
    return { name, players, bowlers: players.slice(6) };
}
function snapshot(raw, seq, matchId) {
    const s = raw;
    if (!s || s.matchId !== matchId || s.seq !== seq)
        throw Error('Missing or inconsistent match snapshot. Do not reset existing match data.');
    return s;
}
function draw(s) {
    const n = Math.random();
    if (n < 0.04)
        return { wides: 1 };
    if (n < 0.06)
        return { noBalls: 1 };
    if (n < 0.11 && !s.innings.freeHit)
        return { dismissal: 'BOWLED' };
    if (n < 0.36)
        return {};
    if (n < 0.68)
        return { batRuns: 1 };
    if (n < 0.81)
        return {
            batRuns: Math.min(2, (s.innings.target ?? Infinity) - s.innings.runs),
        };
    return { batRuns: n < 0.94 ? 4 : 6 };
}
let MatchWriter = class MatchWriter {
    db;
    constructor(db) {
        this.db = db;
    }
    async seed(f) {
        const { id: matchId, teamA, teamB, overs: limit, startAt, settings } = f;
        const initial = (0, cricket_engine_1.start)(matchId, team(teamA), team(teamB), limit);
        return this.db.$transaction(async (tx) => {
            await tx.player.createMany({
                data: initial.teams.flatMap((t) => t.players.map((id, i) => ({
                    id,
                    team: t.name,
                    name: t.name + ' Player ' + (i + 1),
                }))),
                skipDuplicates: true,
            });
            const row = await tx.match.create({
                data: { id: matchId, snapshot: { ...initial } },
            });
            await tx.simulation.create({
                data: {
                    matchId,
                    ...settings,
                    ...(startAt
                        ? { status: 'RUNNING', nextAt: new Date(startAt) }
                        : {}),
                },
            });
            const s = snapshot(row.snapshot, row.lastSeq, matchId);
            if (!row.lastSeq) {
                await tx.matchCycle.createMany({
                    data: [
                        {
                            matchId,
                            cycle: 1,
                            teamA,
                            teamB,
                            oversLimit: s.oversLimit,
                        },
                    ],
                    skipDuplicates: true,
                });
                await tx.innings.createMany({
                    data: [{ matchId, cycle: 1, number: 1, battingTeam: teamA }],
                    skipDuplicates: true,
                });
                await tx.over.createMany({
                    data: [{ matchId, cycle: 1, innings: 1, number: 1 }],
                    skipDuplicates: true,
                });
            }
            return s;
        }, { timeout: 15000 });
    }
    async step(matchId, expected, revision) {
        return this.db.$transaction(async (tx) => {
            const [sim] = await tx.$queryRaw `SELECT *, "nextAt"<=clock_timestamp() AS due FROM "Simulation" WHERE "matchId"=${matchId} FOR UPDATE`;
            if (!sim)
                return null;
            if (revision === null) {
                if (sim.status !== 'PAUSED' || !sim.due)
                    throw new common_1.ConflictException('Manual step requires PAUSED and the current delay to have elapsed');
            }
            else if (sim.status !== 'RUNNING' ||
                !sim.due ||
                sim.revision !== revision)
                return null;
            const [row] = await tx.$queryRaw `SELECT "lastSeq","snapshot" FROM "Match" WHERE "id"=${matchId} FOR UPDATE`;
            if (!row)
                throw Error('Seed match first');
            if (expected !== row.lastSeq)
                return null;
            const prev = snapshot(row.snapshot, expected, matchId);
            const before = prev.phase === 'BREAK'
                ? (0, cricket_engine_1.chase)(prev)
                : prev.phase === 'FINISHED'
                    ? (0, cricket_engine_1.restart)(prev)
                    : prev;
            const transition = (0, cricket_engine_1.deliver)(before, draw(before));
            const { ball, state, event } = transition;
            const { cycle, innings, over } = ball;
            const game = { matchId, cycle };
            const key = { ...game, innings, number: over };
            const now = new Date();
            const i = state.innings;
            if (prev.phase === 'FINISHED')
                await tx.matchCycle.create({
                    data: {
                        ...game,
                        teamA: state.teams[0].name,
                        teamB: state.teams[1].name,
                        oversLimit: state.oversLimit,
                    },
                });
            if (prev.phase !== 'LIVE') {
                await tx.innings.create({
                    data: {
                        ...game,
                        number: innings,
                        battingTeam: i.battingTeam,
                        target: i.target,
                    },
                });
                await tx.over.create({ data: key });
            }
            const ending = event.overComplete || event.inningsComplete;
            await tx.over.update({
                where: { matchId_cycle_innings_number: key },
                data: {
                    state: event.overComplete
                        ? 'COMPLETE'
                        : ending
                            ? 'ABANDONED'
                            : 'LOCKED',
                    lockedAt: event.opening ? now : undefined,
                    endedAt: ending ? now : null,
                    runs: event.overRuns,
                    legalBalls: i.legalBalls - (over - 1) * 6,
                },
            });
            await tx.ball.create({ data: ball });
            await tx.innings.update({
                where: { matchId_cycle_number: { ...game, number: innings } },
                data: {
                    runs: i.runs,
                    wickets: i.wickets,
                    legalBalls: i.legalBalls,
                    endedAt: event.inningsComplete ? now : null,
                },
            });
            if (event.inningsComplete || prev.phase !== 'LIVE')
                await tx.matchCycle.update({
                    where: { matchId_cycle: game },
                    data: {
                        phase: state.phase,
                        result: state.result,
                        endedAt: event.matchComplete ? now : null,
                    },
                });
            await tx.match.update({
                where: { id: matchId },
                data: {
                    lastSeq: state.seq,
                    currentCycle: cycle,
                    snapshot: { ...state },
                },
            });
            const extras = [];
            if (event.overComplete)
                extras.push('match.over.completed');
            if (event.inningsComplete)
                extras.push('match.innings.completed');
            if (event.matchComplete)
                extras.push('match.completed');
            if (event.isWicket)
                extras.push('notification.wicket');
            await tx.outboxEvent.createMany({
                data: [
                    {
                        topic: 'match.ball.created',
                        key: matchId,
                        payload: { ...transition, state: { ...state } },
                    },
                    ...extras.map((topic) => ({ topic, key: matchId, payload: event })),
                ],
            });
            const delay = event.matchComplete
                ? sim.breakMs
                : event.inningsComplete
                    ? sim.inningsMs
                    : event.overComplete
                        ? sim.windowMs
                        : sim.ballMs;
            const [time] = await tx.$queryRaw `SELECT clock_timestamp() AS now`;
            const nextAt = new Date(time.now.getTime() + delay);
            if (event.overComplete && !event.inningsComplete)
                await tx.over.create({
                    data: { ...key, number: over + 1, predictionClosesAt: nextAt },
                });
            await tx.simulation.update({
                where: { matchId },
                data: {
                    revision: { increment: 1 },
                    nextAt,
                    ...(event.matchComplete && !sim.repeat
                        ? { status: 'FINISHED' }
                        : {}),
                },
            });
            return transition;
        }, { maxWait: 8000, timeout: 15000 });
    }
};
exports.MatchWriter = MatchWriter;
exports.MatchWriter = MatchWriter = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof database_1.DatabaseService !== "undefined" && database_1.DatabaseService) === "function" ? _a : Object])
], MatchWriter);
let MatchEvents = class MatchEvents {
    db;
    kafka;
    cache;
    log = new common_1.Logger('MatchEvents');
    timers = new Set();
    stopped = false;
    active = new Set();
    constructor(db, kafka, cache) {
        this.db = db;
        this.kafka = kafka;
        this.cache = cache;
    }
    loop(ms, work) {
        const run = () => {
            if (this.stopped)
                return;
            const at = Date.now();
            const task = work()
                .catch((e) => {
                this.log.error(e instanceof Error ? e.message : 'Loop failed');
            })
                .finally(() => {
                this.active.delete(task);
                if (!this.stopped) {
                    const timer = setTimeout(() => {
                        this.timers.delete(timer);
                        run();
                    }, Math.max(50, ms - (Date.now() - at)));
                    this.timers.add(timer);
                }
            });
            this.active.add(task);
        };
        run();
    }
    async onApplicationBootstrap() {
        await this.kafka.subscribe('demo-score-cache-v1', ['match.ball.created'], async (e) => {
            const matchId = e.key;
            const t = e.payload;
            if (t.state?.matchId !== matchId)
                throw Error('Unexpected match payload');
            if ((await this.cache.publishCommitted(t)) === 'gap') {
                const row = await this.db.match.findUniqueOrThrow({
                    where: { id: matchId },
                });
                await this.cache.restoreCommitted(snapshot(row.snapshot, row.lastSeq, matchId));
                this.log.warn('Redis restored from PostgreSQL. Replay missed deliveries from SQL.');
            }
        });
        this.loop(500, async () => {
            await (0, kafka_1.relayBatch)(this.kafka, () => this.db.outboxEvent.findMany({
                where: {
                    publishedAt: null,
                    topic: {
                        in: [
                            'match.ball.created',
                            'match.over.completed',
                            'match.innings.completed',
                            'match.completed',
                            'notification.wicket',
                        ],
                    },
                },
                orderBy: { position: 'asc' },
                take: 25,
            }), (id) => this.db.outboxEvent.update({
                where: { id },
                data: { publishedAt: new Date() },
            }));
        });
    }
    async onModuleDestroy() {
        this.stopped = true;
        this.timers.forEach((t) => clearTimeout(t));
        await Promise.allSettled(this.active);
    }
};
exports.MatchEvents = MatchEvents;
exports.MatchEvents = MatchEvents = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_b = typeof database_1.DatabaseService !== "undefined" && database_1.DatabaseService) === "function" ? _b : Object, typeof (_c = typeof kafka_1.KafkaService !== "undefined" && kafka_1.KafkaService) === "function" ? _c : Object, typeof (_d = typeof cricket_engine_1.ScoreCache !== "undefined" && cricket_engine_1.ScoreCache) === "function" ? _d : Object])
], MatchEvents);
let LiveMatchModule = class LiveMatchModule {
};
exports.LiveMatchModule = LiveMatchModule;
exports.LiveMatchModule = LiveMatchModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({ isGlobal: true }),
            database_1.DatabaseModule,
            kafka_1.KafkaModule,
            cricket_engine_1.CricketEngineModule,
        ],
        providers: [MatchWriter, MatchEvents],
        exports: [MatchWriter],
    })
], LiveMatchModule);


/***/ },

/***/ "./apps/match-service/src/match-service.controller.ts"
/*!************************************************************!*\
  !*** ./apps/match-service/src/match-service.controller.ts ***!
  \************************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var _a;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.MatchServiceController = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const match_service_service_1 = __webpack_require__(/*! ./match-service.service */ "./apps/match-service/src/match-service.service.ts");
let MatchServiceController = class MatchServiceController {
    matchServiceService;
    constructor(matchServiceService) {
        this.matchServiceService = matchServiceService;
    }
    getHello() {
        return this.matchServiceService.getHello();
    }
};
exports.MatchServiceController = MatchServiceController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", String)
], MatchServiceController.prototype, "getHello", null);
exports.MatchServiceController = MatchServiceController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [typeof (_a = typeof match_service_service_1.MatchServiceService !== "undefined" && match_service_service_1.MatchServiceService) === "function" ? _a : Object])
], MatchServiceController);


/***/ },

/***/ "./apps/match-service/src/match-service.module.ts"
/*!********************************************************!*\
  !*** ./apps/match-service/src/match-service.module.ts ***!
  \********************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.MatchServiceModule = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const match_service_controller_1 = __webpack_require__(/*! ./match-service.controller */ "./apps/match-service/src/match-service.controller.ts");
const match_service_service_1 = __webpack_require__(/*! ./match-service.service */ "./apps/match-service/src/match-service.service.ts");
const matches_internal_1 = __webpack_require__(/*! ./matches.internal */ "./apps/match-service/src/matches.internal.ts");
let MatchServiceModule = class MatchServiceModule {
};
exports.MatchServiceModule = MatchServiceModule;
exports.MatchServiceModule = MatchServiceModule = __decorate([
    (0, common_1.Module)({
        imports: [matches_internal_1.MatchRoutesModule],
        controllers: [match_service_controller_1.MatchServiceController],
        providers: [match_service_service_1.MatchServiceService],
    })
], MatchServiceModule);


/***/ },

/***/ "./apps/match-service/src/match-service.service.ts"
/*!*********************************************************!*\
  !*** ./apps/match-service/src/match-service.service.ts ***!
  \*********************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.MatchServiceService = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
let MatchServiceService = class MatchServiceService {
    getHello() {
        return 'Hello World!';
    }
};
exports.MatchServiceService = MatchServiceService;
exports.MatchServiceService = MatchServiceService = __decorate([
    (0, common_1.Injectable)()
], MatchServiceService);


/***/ },

/***/ "./apps/match-service/src/matches.internal.ts"
/*!****************************************************!*\
  !*** ./apps/match-service/src/matches.internal.ts ***!
  \****************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var _a, _b, _c, _d;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.MatchRoutesModule = exports.InternalMatchesController = exports.InternalKeyGuard = void 0;
const simulation_1 = __webpack_require__(/*! ../../../libs/contracts/src/simulation */ "./libs/contracts/src/simulation.ts");
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const node_crypto_1 = __webpack_require__(/*! node:crypto */ "node:crypto");
const database_1 = __webpack_require__(/*! @app/database */ "./libs/database/src/index.ts");
const cricket_engine_1 = __webpack_require__(/*! @app/cricket-engine */ "./libs/cricket-engine/src/index.ts");
const live_match_1 = __webpack_require__(/*! ./live-match */ "./apps/match-service/src/live-match.ts");
let InternalKeyGuard = class InternalKeyGuard {
    canActivate(ctx) {
        const key = process.env.MATCH_INTERNAL_KEY;
        const sent = ctx
            .switchToHttp()
            .getRequest().headers['x-match-key'];
        if (!key ||
            key.length < 32 ||
            !sent ||
            Buffer.byteLength(key) !== Buffer.byteLength(sent) ||
            !(0, node_crypto_1.timingSafeEqual)(Buffer.from(key), Buffer.from(sent)))
            throw new common_1.ForbiddenException();
        return true;
    }
};
exports.InternalKeyGuard = InternalKeyGuard;
exports.InternalKeyGuard = InternalKeyGuard = __decorate([
    (0, common_1.Injectable)()
], InternalKeyGuard);
function summary(s) {
    const i = s.innings;
    return {
        id: s.matchId,
        matchId: s.matchId,
        cycleId: s.cycle,
        lastSeq: s.seq,
        teams: s.teams.map((t) => t.name),
        oversLimit: s.oversLimit,
        innings: i.number,
        battingTeam: i.battingTeam,
        status: s.phase,
        score: (0, cricket_engine_1.score)(s),
        strikerId: s.phase === 'LIVE' ? i.batters[i.striker].id : null,
        partnerId: s.phase === 'LIVE' ? i.batters[i.partner].id : null,
        bowlerId: s.phase === 'LIVE'
            ? i.bowlers[Math.floor(i.legalBalls / 6) % i.bowlers.length].id
            : null,
    };
}
function checked(id, seq, value) {
    const s = value;
    if (!s || s.matchId !== id || s.seq !== seq || !s.innings || !s.teams)
        throw new common_1.ServiceUnavailableException('Missing match snapshot');
    return s;
}
let InternalMatchesController = class InternalMatchesController {
    db;
    cache;
    writer;
    constructor(db, cache, writer) {
        this.db = db;
        this.cache = cache;
        this.writer = writer;
    }
    async head(id) {
        const row = await this.db.match.findUnique({
            where: { id },
            select: { lastSeq: true },
        });
        if (!row)
            throw new common_1.NotFoundException('Unknown match');
        return row.lastSeq;
    }
    async state(id) {
        if (!/^[\w-]{1,64}$/.test(id))
            throw new common_1.BadRequestException();
        const [seq, cached] = await Promise.all([
            this.head(id),
            Promise.race([
                this.cache.read(id).catch(() => null),
                new Promise((resolve) => setTimeout(() => resolve(null), 150)),
            ]),
        ]);
        if (cached?.matchId === id &&
            cached.seq === seq &&
            cached.innings &&
            cached.teams)
            return cached;
        const row = await this.db.match.findUnique({
            where: { id },
            select: { lastSeq: true, snapshot: true },
        });
        if (!row)
            throw new common_1.NotFoundException();
        return checked(id, row.lastSeq, row.snapshot);
    }
    async list() {
        const rows = await this.db.match.findMany({
            orderBy: { id: 'asc' },
            select: { id: true, snapshot: true, lastSeq: true },
        });
        return {
            matches: rows.map((r) => r.snapshot
                ? summary(checked(r.id, r.lastSeq, r.snapshot))
                : { id: r.id, lastSeq: r.lastSeq, status: 'UNINITIALIZED' }),
        };
    }
    async detail(id) {
        return summary(await this.state(id));
    }
    async card(id) {
        const s = await this.state(id);
        const players = await this.db.player.findMany({
            where: { id: { in: s.teams.flatMap((t) => t.players) } },
            select: { id: true, name: true, team: true },
        });
        const names = new Map(players.map((p) => [p.id, p.name]));
        const card = (i) => {
            const { batters, bowlers } = (0, cricket_engine_1.stats)(i);
            return {
                number: i.number,
                battingTeam: i.battingTeam,
                runs: i.runs,
                wickets: i.wickets,
                overs: (0, cricket_engine_1.overs)(i.legalBalls),
                target: i.target,
                extras: i.extras,
                batters: batters.map((b) => ({ ...b, name: names.get(b.id) ?? b.id })),
                bowlers: bowlers.map((b) => ({ ...b, name: names.get(b.id) ?? b.id })),
            };
        };
        return {
            ...summary(s),
            scorecard: s.first ? [card(s.first), card(s.innings)] : [card(s.innings)],
        };
    }
    async balls(id, since = '0') {
        if (typeof since !== 'string' ||
            !/^\d+$/.test(since) ||
            Number(since) > 2147483647)
            throw new common_1.BadRequestException();
        const lastSeq = await this.head(id);
        const rows = await this.db.ball.findMany({
            where: { matchId: id, seq: { gt: Number(since), lte: lastSeq } },
            orderBy: { seq: 'asc' },
        });
        return {
            balls: rows.map((b) => {
                const extras = b.wides + b.noBalls + b.byes + b.legByes;
                return {
                    ...b,
                    type: 'ball',
                    cycleId: b.cycle,
                    batter: b.strikerId,
                    bowler: b.bowlerId,
                    runs: b.batRuns + extras,
                    extras,
                    isLegal: !b.wides && !b.noBalls,
                    isWicket: b.dismissal !== null,
                    score: b.scoreAfter,
                };
            }),
        };
    }
    async create(body) {
        let f;
        try {
            f = (0, simulation_1.fixture)(body);
        }
        catch {
            throw new common_1.BadRequestException('Invalid fixture');
        }
        try {
            const s = await this.writer.seed(f);
            return summary(s);
        }
        catch (e) {
            if (e.code === 'P2002')
                throw new common_1.ConflictException('Match ID already exists');
            throw e;
        }
    }
    async tick(id, data) {
        if (!Number.isSafeInteger(data?.seq) ||
            !Number.isSafeInteger(data?.revision))
            throw new common_1.BadRequestException();
        const t = await this.writer.step(id, data.seq, data.revision);
        return { advanced: !!t, seq: t?.state.seq };
    }
    async simulate(id) {
        const seq = await this.head(id);
        const t = await this.writer.step(id, seq, null);
        if (!t)
            throw new common_1.ConflictException('Another delivery committed. Refresh the match.');
        return t.event;
    }
};
exports.InternalMatchesController = InternalMatchesController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], InternalMatchesController.prototype, "list", null);
__decorate([
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], InternalMatchesController.prototype, "detail", null);
__decorate([
    (0, common_1.Get)(':id/scorecard'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], InternalMatchesController.prototype, "card", null);
__decorate([
    (0, common_1.Get)(':id/balls'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Query)('since')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], InternalMatchesController.prototype, "balls", null);
__decorate([
    (0, common_1.Post)('schedule/create'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [typeof (_d = typeof Record !== "undefined" && Record) === "function" ? _d : Object]),
    __metadata("design:returntype", Promise)
], InternalMatchesController.prototype, "create", null);
__decorate([
    (0, common_1.Post)(':id/tick'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], InternalMatchesController.prototype, "tick", null);
__decorate([
    (0, common_1.Post)(':id/simulate'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], InternalMatchesController.prototype, "simulate", null);
exports.InternalMatchesController = InternalMatchesController = __decorate([
    (0, common_1.Controller)('internal/matches'),
    (0, common_1.UseGuards)(InternalKeyGuard),
    __metadata("design:paramtypes", [typeof (_a = typeof database_1.DatabaseService !== "undefined" && database_1.DatabaseService) === "function" ? _a : Object, typeof (_b = typeof cricket_engine_1.ScoreCache !== "undefined" && cricket_engine_1.ScoreCache) === "function" ? _b : Object, typeof (_c = typeof live_match_1.MatchWriter !== "undefined" && live_match_1.MatchWriter) === "function" ? _c : Object])
], InternalMatchesController);
const common_2 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const database_2 = __webpack_require__(/*! @app/database */ "./libs/database/src/index.ts");
const cricket_engine_2 = __webpack_require__(/*! @app/cricket-engine */ "./libs/cricket-engine/src/index.ts");
const live_match_2 = __webpack_require__(/*! ./live-match */ "./apps/match-service/src/live-match.ts");
let MatchRoutesModule = class MatchRoutesModule {
};
exports.MatchRoutesModule = MatchRoutesModule;
exports.MatchRoutesModule = MatchRoutesModule = __decorate([
    (0, common_2.Module)({
        imports: [live_match_2.LiveMatchModule, database_2.DatabaseModule, cricket_engine_2.CricketEngineModule],
        controllers: [InternalMatchesController],
        providers: [InternalKeyGuard],
    })
], MatchRoutesModule);


/***/ },

/***/ "./libs/contracts/src/simulation.ts"
/*!******************************************!*\
  !*** ./libs/contracts/src/simulation.ts ***!
  \******************************************/
(__unused_webpack_module, exports) {


Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.config = config;
exports.fixture = fixture;
exports.nextStatus = nextStatus;
const ranges = {
    ballMs: [1000, 60000],
    windowMs: [5000, 15000],
    inningsMs: [1000, 600000],
    breakMs: [1000, 3600000],
};
function config(raw) {
    const out = {};
    for (const [name, v] of Object.entries(raw)) {
        if (name === 'repeat' && typeof v === 'boolean') {
            out.repeat = v;
            continue;
        }
        if (!Object.hasOwn(ranges, name))
            throw Error('Unknown setting ' + name);
        const key = name;
        const [lo, hi] = ranges[key];
        if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi)
            throw Error(name + ' must be ' + lo + '–' + hi);
        out[key] = v;
    }
    return out;
}
function fixture(raw) {
    const { id, teamA, teamB, overs = 20, startAt, ...rest } = raw;
    if (typeof id !== 'string' || !/^[-a-z0-9_]{1,48}$/.test(id))
        throw Error('Use a lowercase match ID');
    if (typeof teamA !== 'string' ||
        typeof teamB !== 'string' ||
        ![teamA, teamB].every((t) => /^[A-Z]{2,8}$/.test(t)) ||
        teamA === teamB)
        throw Error('Provide two different uppercase team codes');
    if (typeof overs !== 'number' ||
        !Number.isInteger(overs) ||
        overs < 1 ||
        overs > 20)
        throw Error('Overs must be 1–20');
    if (startAt !== undefined &&
        (typeof startAt !== 'string' ||
            !Number.isFinite(Date.parse(startAt)) ||
            !/(Z|[+-]\d\d:\d\d)$/.test(startAt)))
        throw Error('Use an ISO date with timezone');
    return { id, teamA, teamB, overs, startAt, settings: config(rest) };
}
function nextStatus(current, action) {
    if (action === 'pause' && current === 'RUNNING')
        return 'PAUSED';
    if ((action === 'resume' && current === 'PAUSED') ||
        (action === 'start' && ['STOPPED', 'FINISHED'].includes(current)))
        return 'RUNNING';
    if (action === 'stop' && ['PAUSED', 'RUNNING'].includes(current))
        return 'STOPPED';
    throw Error('Invalid simulation transition');
}


/***/ },

/***/ "./libs/cricket-engine/src/cache.ts"
/*!******************************************!*\
  !*** ./libs/cricket-engine/src/cache.ts ***!
  \******************************************/
(__unused_webpack_module, exports) {


Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.ScoreCache = void 0;
exports.keys = keys;
const apply = `
local last = redis.call("GET", KEYS[1])
local seq = ARGV[1]
if last then
 if #last > #seq or (#last == #seq and last >= seq) then return 0 end
 if last ~= ARGV[2] then return -1 end
elseif ARGV[2] ~= "0" then return -1 end
local t = redis.call("TYPE",KEYS[3]).ok
if t ~= "none" and t ~= "list" then return redis.error_reply("Invalid recent list") end
if ARGV[6] == "1" then redis.call("DEL",KEYS[3]) end
redis.call("LPUSH",KEYS[3],ARGV[4])
redis.call("LTRIM",KEYS[3],0,29)
redis.call("SET",KEYS[2],ARGV[3])
redis.call("SET",KEYS[1],seq)
redis.call("PUBLISH",ARGV[5],ARGV[4])
return 1
`;
const restore = `
local last=redis.call("GET",KEYS[1])
if last and (#last>#ARGV[1] or (#last==#ARGV[1] and last>ARGV[1]) or (last==ARGV[1] and redis.call('EXISTS',KEYS[2])==1)) then return 0 end
redis.call("DEL",KEYS[3])
redis.call("SET",KEYS[2],ARGV[2])
redis.call("SET",KEYS[1],ARGV[1])
return 1
`;
function keys(id) {
    if (!/^[\w-]{1,64}$/.test(id))
        throw new Error('Bad match id');
    const base = 'krikbuzz:v1:{' + id + '}:';
    return {
        seq: base + 'seq',
        state: base + 'state',
        recent: base + 'recent',
        channel: 'match:' + id + ':balls',
    };
}
class ScoreCache {
    client;
    constructor(client) {
        this.client = client;
    }
    async read(id) {
        const value = await this.client.get(keys(id).state);
        return value ? JSON.parse(value) : null;
    }
    async recent(id) {
        return (await this.client.lrange(keys(id).recent, 0, 29))
            .reverse()
            .map((s) => JSON.parse(s));
    }
    async publishCommitted({ state, event }) {
        if (state.matchId !== event.matchId ||
            state.seq !== event.seq ||
            state.cycle !== event.cycle ||
            !Number.isSafeInteger(state.seq) ||
            state.seq < 1)
            throw new Error('Mismatched snapshot');
        const k = keys(state.matchId);
        const code = await this.client.eval(apply, 3, k.seq, k.state, k.recent, String(state.seq), String(state.seq - 1), JSON.stringify(state), JSON.stringify(event), k.channel, event.innings === 1 && event.over === 1 && event.opening ? '1' : '0');
        return code === 1 ? 'published' : code === 0 ? 'stale' : 'gap';
    }
    async restoreCommitted(s) {
        if (!Number.isSafeInteger(s.seq) || s.seq < 0)
            throw new Error('Invalid sequence');
        const k = keys(s.matchId);
        return ((await this.client.eval(restore, 3, k.seq, k.state, k.recent, String(s.seq), JSON.stringify(s))) === 1);
    }
}
exports.ScoreCache = ScoreCache;


/***/ },

/***/ "./libs/cricket-engine/src/cricket-engine.module.ts"
/*!**********************************************************!*\
  !*** ./libs/cricket-engine/src/cricket-engine.module.ts ***!
  \**********************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.CricketEngineModule = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const redis_1 = __webpack_require__(/*! @app/redis */ "./libs/redis/src/index.ts");
const cricket_engine_service_1 = __webpack_require__(/*! ./cricket-engine.service */ "./libs/cricket-engine/src/cricket-engine.service.ts");
const cache_1 = __webpack_require__(/*! ./cache */ "./libs/cricket-engine/src/cache.ts");
let CricketEngineModule = class CricketEngineModule {
};
exports.CricketEngineModule = CricketEngineModule;
exports.CricketEngineModule = CricketEngineModule = __decorate([
    (0, common_1.Module)({
        imports: [redis_1.RedisModule],
        providers: [
            cricket_engine_service_1.CricketEngineService,
            {
                provide: cache_1.ScoreCache,
                inject: [redis_1.RedisService],
                useFactory: (r) => new cache_1.ScoreCache(r.getClient()),
            },
        ],
        exports: [cricket_engine_service_1.CricketEngineService, cache_1.ScoreCache],
    })
], CricketEngineModule);


/***/ },

/***/ "./libs/cricket-engine/src/cricket-engine.service.ts"
/*!***********************************************************!*\
  !*** ./libs/cricket-engine/src/cricket-engine.service.ts ***!
  \***********************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.CricketEngineService = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const engine_1 = __webpack_require__(/*! ./engine */ "./libs/cricket-engine/src/engine.ts");
let CricketEngineService = class CricketEngineService {
    start = engine_1.start;
    deliver = engine_1.deliver;
    chase = engine_1.chase;
    restart = engine_1.restart;
    score = engine_1.score;
    stats = engine_1.stats;
};
exports.CricketEngineService = CricketEngineService;
exports.CricketEngineService = CricketEngineService = __decorate([
    (0, common_1.Injectable)()
], CricketEngineService);


/***/ },

/***/ "./libs/cricket-engine/src/engine.ts"
/*!*******************************************!*\
  !*** ./libs/cricket-engine/src/engine.ts ***!
  \*******************************************/
(__unused_webpack_module, exports) {


Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.overs = void 0;
exports.start = start;
exports.chase = chase;
exports.restart = restart;
exports.score = score;
exports.stats = stats;
exports.deliver = deliver;
const batter = (id) => ({
    id,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    out: null,
});
const bowler = (id) => ({ id, runs: 0, balls: 0, wickets: 0 });
function innings(n, bat, field, target) {
    return {
        number: n,
        battingTeam: bat.name,
        target,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
        freeHit: false,
        batters: bat.players.map(batter),
        bowlers: field.bowlers.map(bowler),
        striker: 0,
        partner: 1,
        overRuns: 0,
        deliveries: 0,
    };
}
function check(ok, msg) {
    if (!ok)
        throw new Error(msg);
}
function start(matchId, first, second, oversLimit = 20, cycle = 1, seq = 0) {
    check(/^[\w-]{1,64}$/.test(matchId), 'Invalid match ID');
    check(Number.isInteger(oversLimit) && oversLimit >= 1 && oversLimit <= 20, 'Overs must be 1–20');
    check(Number.isSafeInteger(seq) &&
        seq >= 0 &&
        Number.isSafeInteger(cycle) &&
        cycle > 0, 'Invalid counters');
    check(first.name !== second.name &&
        new Set([...first.players, ...second.players]).size === 22, 'Use distinct teams and player IDs');
    for (const t of [first, second]) {
        check(t.name.trim() &&
            t.players.length === 11 &&
            t.players.every((id) => typeof id === 'string' && id.trim()), 'Need 11 player IDs');
        check(t.bowlers.length >= 5 &&
            new Set(t.bowlers).size === t.bowlers.length &&
            t.bowlers.every((id) => t.players.includes(id)), 'Need at least five distinct eligible bowlers');
    }
    return structuredClone({
        matchId,
        cycle,
        seq,
        oversLimit,
        teams: [first, second],
        phase: 'LIVE',
        innings: innings(1, first, second, null),
        first: null,
        result: null,
    });
}
function chase(s) {
    check(s.phase === 'BREAK', 'First innings still active or already chased');
    return {
        ...structuredClone(s),
        first: structuredClone(s.innings),
        innings: innings(2, s.teams[1], s.teams[0], s.innings.runs + 1),
        phase: 'LIVE',
    };
}
function restart(s) {
    check(s.phase === 'FINISHED', 'Match still active');
    return start(s.matchId, ...s.teams, s.oversLimit, s.cycle + 1, s.seq);
}
const overs = (balls) => Math.floor(balls / 6) + '.' + (balls % 6);
exports.overs = overs;
function rate(runs, balls, unit) {
    return balls ? Number(((runs * unit) / balls).toFixed(2)) : 0;
}
function score(s) {
    const i = s.innings, remaining = s.oversLimit * 6 - i.legalBalls;
    const needed = i.target === null ? null : Math.max(0, i.target - i.runs);
    return {
        runs: i.runs,
        wickets: i.wickets,
        overs: (0, exports.overs)(i.legalBalls),
        legalBalls: i.legalBalls,
        runRate: rate(i.runs, i.legalBalls, 6),
        target: i.target,
        needed,
        remaining,
        requiredRate: needed !== null && s.phase === 'LIVE' ? rate(needed, remaining, 6) : null,
        freeHit: s.phase === 'LIVE' && i.freeHit,
        phase: s.phase,
        result: s.result,
    };
}
function stats(i) {
    return {
        batters: i.batters.map((b) => ({
            ...b,
            strikeRate: rate(b.runs, b.balls, 100),
        })),
        bowlers: i.bowlers.map((b) => ({
            ...b,
            overs: (0, exports.overs)(b.balls),
            economy: rate(b.runs, b.balls, 6),
        })),
    };
}
function deliver(previous, d) {
    check(previous.phase === 'LIVE', 'Innings closed');
    check(previous.seq < Number.MAX_SAFE_INTEGER, 'Sequence exhausted');
    const state = structuredClone(previous), i = state.innings;
    const { batRuns = 0, wides = 0, noBalls = 0, byes = 0, legByes = 0, dismissal, out = 'striker', crossed = false, } = d;
    check(Object.keys(d).every((k) => [
        'batRuns',
        'wides',
        'noBalls',
        'byes',
        'legByes',
        'dismissal',
        'out',
        'crossed',
    ].includes(k)), 'Unknown delivery field');
    check([batRuns, wides, noBalls, byes, legByes].every((n) => Number.isInteger(n) && n >= 0) &&
        batRuns <= 6 &&
        wides <= 5 &&
        noBalls <= 1 &&
        byes <= 4 &&
        legByes <= 4, 'Invalid runs');
    check([batRuns, wides, byes, legByes].filter(Boolean).length <= 1 &&
        !(noBalls && wides), 'Conflicting extras');
    check(dismissal === undefined ||
        ['BOWLED', 'CAUGHT', 'LBW', 'STUMPED', 'HIT_WICKET', 'RUN_OUT'].includes(dismissal), 'Unknown dismissal');
    check(typeof crossed === 'boolean' && ['striker', 'partner'].includes(out), 'Invalid ends');
    check(dismissal === 'RUN_OUT' || (!crossed && out === 'striker'), 'Only run outs support crossed or partner');
    const legal = !wides && !noBalls;
    const completed = batRuns + byes + legByes + Math.max(0, wides - 1);
    const runs = batRuns + wides + noBalls + byes + legByes;
    if (dismissal && dismissal !== 'RUN_OUT') {
        check(!i.freeHit && !noBalls, 'Only run out supported on free hit or no ball');
        check(!completed && (!wides || ['STUMPED', 'HIT_WICKET'].includes(dismissal)), 'Invalid wicket');
    }
    check(!(dismissal === 'RUN_OUT' && (batRuns === 4 || batRuns === 6)), 'Boundary cannot be a run out');
    if (i.target !== null && i.runs + runs >= i.target) {
        check(!dismissal, 'Win precedes dismissal');
        check(i.runs + (noBalls || Number(wides > 0)) < i.target || !completed, 'Penalty already wins match');
        check(i.runs + runs === i.target ||
            [4, 6].includes(batRuns) ||
            byes === 4 ||
            legByes === 4 ||
            wides === 5, 'Stop running at target');
    }
    const over = Math.floor(i.legalBalls / 6) + 1, opening = i.deliveries === 0;
    const b = i.batters[i.striker], p = i.batters[i.partner], f = i.bowlers[(over - 1) % i.bowlers.length];
    const dismissed = dismissal ? (out === 'partner' ? p : b) : null;
    const wasFreeHit = i.freeHit;
    i.runs += runs;
    i.overRuns += runs;
    i.deliveries++;
    i.extras.wides += wides;
    i.extras.noBalls += noBalls;
    i.extras.byes += byes;
    i.extras.legByes += legByes;
    b.runs += batRuns;
    if (!wides)
        b.balls++;
    if (batRuns === 4)
        b.fours++;
    if (batRuns === 6)
        b.sixes++;
    f.runs += batRuns + wides + noBalls;
    if (legal) {
        i.legalBalls++;
        f.balls++;
    }
    i.freeHit = !!noBalls || (!!wides && wasFreeHit);
    const swap = () => {
        [i.striker, i.partner] = [i.partner, i.striker];
    };
    if ((completed + Number(crossed)) % 2)
        swap();
    if (dismissed && dismissal) {
        dismissed.out = dismissal;
        i.wickets++;
        if (dismissal !== 'RUN_OUT')
            f.wickets++;
        if (i.wickets < 10) {
            if (i.batters[i.striker] === dismissed)
                i.striker = i.wickets + 1;
            else
                i.partner = i.wickets + 1;
        }
    }
    const overComplete = legal && i.legalBalls % 6 === 0, overRuns = i.overRuns;
    const won = i.target !== null && i.runs >= i.target;
    const inningsComplete = won || i.wickets === 10 || i.legalBalls === state.oversLimit * 6;
    if (overComplete) {
        if (!inningsComplete)
            swap();
        i.overRuns = 0;
        i.deliveries = 0;
    }
    if (inningsComplete) {
        i.freeHit = false;
        if (i.number === 1)
            state.phase = 'BREAK';
        else {
            state.phase = 'FINISHED';
            const margin = state.first.runs - i.runs;
            state.result = won
                ? state.teams[1].name +
                    ' won by ' +
                    (10 - i.wickets) +
                    (i.wickets === 9 ? ' wicket' : ' wickets')
                : margin === 0
                    ? 'Tie'
                    : state.teams[0].name +
                        ' won by ' +
                        margin +
                        (margin === 1 ? ' run' : ' runs');
        }
    }
    state.seq++;
    const ball = {
        matchId: state.matchId,
        cycle: state.cycle,
        seq: state.seq,
        innings: i.number,
        over,
        strikerId: b.id,
        partnerId: p.id,
        bowlerId: f.id,
        dismissedId: dismissed?.id ?? null,
        dismissal: dismissal ?? null,
        batRuns,
        wides,
        noBalls,
        byes,
        legByes,
        scoreAfter: score(state),
    };
    const event = {
        type: 'ball',
        ...ball,
        cycleId: state.cycle,
        batter: b.id,
        bowler: f.id,
        runs,
        extras: runs - batRuns,
        isLegal: legal,
        isWicket: !!dismissal,
        wasFreeHit,
        opening,
        overComplete,
        overRuns,
        inningsComplete,
        matchComplete: state.phase === 'FINISHED',
        score: ball.scoreAfter,
    };
    return { state, ball, event };
}


/***/ },

/***/ "./libs/cricket-engine/src/index.ts"
/*!******************************************!*\
  !*** ./libs/cricket-engine/src/index.ts ***!
  \******************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
__exportStar(__webpack_require__(/*! ./engine */ "./libs/cricket-engine/src/engine.ts"), exports);
__exportStar(__webpack_require__(/*! ./cache */ "./libs/cricket-engine/src/cache.ts"), exports);
__exportStar(__webpack_require__(/*! ./cricket-engine.service */ "./libs/cricket-engine/src/cricket-engine.service.ts"), exports);
__exportStar(__webpack_require__(/*! ./cricket-engine.module */ "./libs/cricket-engine/src/cricket-engine.module.ts"), exports);


/***/ },

/***/ "./libs/database/src/database.module.ts"
/*!**********************************************!*\
  !*** ./libs/database/src/database.module.ts ***!
  \**********************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.DatabaseModule = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const database_service_1 = __webpack_require__(/*! ./database.service */ "./libs/database/src/database.service.ts");
let DatabaseModule = class DatabaseModule {
};
exports.DatabaseModule = DatabaseModule;
exports.DatabaseModule = DatabaseModule = __decorate([
    (0, common_1.Module)({
        imports: [config_1.ConfigModule],
        providers: [database_service_1.DatabaseService],
        exports: [database_service_1.DatabaseService],
    })
], DatabaseModule);


/***/ },

/***/ "./libs/database/src/database.service.ts"
/*!***********************************************!*\
  !*** ./libs/database/src/database.service.ts ***!
  \***********************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var DatabaseService_1;
var _a;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.DatabaseService = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const adapter_pg_1 = __webpack_require__(/*! @prisma/adapter-pg */ "@prisma/adapter-pg");
const client_1 = __webpack_require__(/*! ./generated/prisma/client */ "./libs/database/src/generated/prisma/client.ts");
let DatabaseService = DatabaseService_1 = class DatabaseService extends client_1.PrismaClient {
    logger = new common_1.Logger(DatabaseService_1.name);
    constructor(configService) {
        const adapter = new adapter_pg_1.PrismaPg({
            connectionString: configService.getOrThrow('DATABASE_URL'),
            max: 5,
        });
        super({ adapter });
    }
    async onModuleInit() {
        await this.$connect();
        await this.$queryRaw `SELECT 1`;
        this.logger.log('PostgreSQL connected successfully');
    }
    async onModuleDestroy() {
        await this.$disconnect();
        this.logger.log('PostgreSQL disconnected');
    }
};
exports.DatabaseService = DatabaseService;
exports.DatabaseService = DatabaseService = DatabaseService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof config_1.ConfigService !== "undefined" && config_1.ConfigService) === "function" ? _a : Object])
], DatabaseService);


/***/ },

/***/ "./libs/database/src/generated/prisma/client.ts"
/*!******************************************************!*\
  !*** ./libs/database/src/generated/prisma/client.ts ***!
  \******************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.Prisma = exports.PrismaClient = exports.$Enums = void 0;
const $Class = __importStar(__webpack_require__(/*! ./internal/class */ "./libs/database/src/generated/prisma/internal/class.ts"));
const Prisma = __importStar(__webpack_require__(/*! ./internal/prismaNamespace */ "./libs/database/src/generated/prisma/internal/prismaNamespace.ts"));
exports.Prisma = Prisma;
exports.$Enums = __importStar(__webpack_require__(/*! ./enums */ "./libs/database/src/generated/prisma/enums.ts"));
__exportStar(__webpack_require__(/*! ./enums */ "./libs/database/src/generated/prisma/enums.ts"), exports);
exports.PrismaClient = $Class.getPrismaClientClass();


/***/ },

/***/ "./libs/database/src/generated/prisma/enums.ts"
/*!*****************************************************!*\
  !*** ./libs/database/src/generated/prisma/enums.ts ***!
  \*****************************************************/
(__unused_webpack_module, exports) {


Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.Moderation = exports.Bucket = exports.Dismissal = exports.OverState = exports.Phase = exports.Role = void 0;
exports.Role = {
    FAN: 'FAN',
    ADMIN: 'ADMIN'
};
exports.Phase = {
    LIVE: 'LIVE',
    BREAK: 'BREAK',
    FINISHED: 'FINISHED'
};
exports.OverState = {
    OPEN: 'OPEN',
    LOCKED: 'LOCKED',
    COMPLETE: 'COMPLETE',
    ABANDONED: 'ABANDONED'
};
exports.Dismissal = {
    BOWLED: 'BOWLED',
    CAUGHT: 'CAUGHT',
    LBW: 'LBW',
    RUN_OUT: 'RUN_OUT',
    STUMPED: 'STUMPED',
    HIT_WICKET: 'HIT_WICKET'
};
exports.Bucket = {
    LOW: 'LOW',
    MEDIUM: 'MEDIUM',
    HIGH: 'HIGH'
};
exports.Moderation = {
    PENDING: 'PENDING',
    APPROVED: 'APPROVED',
    REJECTED: 'REJECTED'
};


/***/ },

/***/ "./libs/database/src/generated/prisma/internal/class.ts"
/*!**************************************************************!*\
  !*** ./libs/database/src/generated/prisma/internal/class.ts ***!
  \**************************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.getPrismaClientClass = getPrismaClientClass;
const runtime = __importStar(__webpack_require__(/*! @prisma/client/runtime/client */ "@prisma/client/runtime/client"));
const config = {
    "previewFeatures": [],
    "clientVersion": "7.10.1",
    "engineVersion": "d1b3f377ca835d73fd50954a5e22128b9ebdd6b8",
    "activeProvider": "postgresql",
    "inlineSchema": "generator client {\n  provider            = \"prisma-client\"\n  output              = \"../src/generated/prisma\"\n  moduleFormat        = \"cjs\"\n  importFileExtension = \"\"\n}\n\ndatasource db {\n  provider = \"postgresql\"\n}\n\nenum Role {\n  FAN\n  ADMIN\n}\n\nmodel User {\n  id        String    @id @default(uuid())\n  clerkId   String    @unique\n  email     String    @unique\n  name      String?\n  imageUrl  String?\n  role      Role      @default(FAN)\n  disabled  Boolean   @default(false)\n  deletedAt DateTime?\n  createdAt DateTime  @default(now())\n  updatedAt DateTime  @updatedAt\n\n  clerkBlocked Boolean @default(false)\n  clerkVersion BigInt  @default(0)\n\n  predictions Prediction[]\n  messages    ChatMessage[]\n  questions   MatchQuestion[]\n\n  @@map(\"users\")\n}\n\nmodel Match {\n  id           String       @id\n  lastSeq      Int          @default(0)\n  currentCycle Int          @default(1)\n  snapshot     Json?\n  cycles       MatchCycle[]\n  simulation   Simulation?\n}\n\nenum Phase {\n  LIVE\n  BREAK\n  FINISHED\n}\n\nmodel MatchCycle {\n  matchId    String\n  cycle      Int\n  match      Match           @relation(fields: [matchId], references: [id])\n  teamA      String\n  teamB      String\n  oversLimit Int             @default(20)\n  phase      Phase           @default(LIVE)\n  startedAt  DateTime        @default(now())\n  endedAt    DateTime?\n  result     String?\n  innings    Innings[]\n  messages   ChatMessage[]\n  questions  MatchQuestion[]\n\n  @@id([matchId, cycle])\n}\n\nmodel Innings {\n  matchId     String\n  cycle       Int\n  number      Int\n  game        MatchCycle @relation(fields: [matchId, cycle], references: [matchId, cycle])\n  battingTeam String\n  target      Int?\n  runs        Int        @default(0)\n  wickets     Int        @default(0)\n  legalBalls  Int        @default(0)\n  summary     Json?\n  endedAt     DateTime?\n  overs       Over[]\n\n  @@id([matchId, cycle, number])\n}\n\nenum OverState {\n  OPEN\n  LOCKED\n  COMPLETE\n  ABANDONED\n}\n\nmodel Over {\n  matchId            String\n  cycle              Int\n  innings            Int\n  number             Int\n  parent             Innings      @relation(fields: [matchId, cycle, innings], references: [matchId, cycle, number])\n  state              OverState    @default(OPEN)\n  runs               Int          @default(0)\n  legalBalls         Int          @default(0)\n  predictionClosesAt DateTime?    @db.Timestamptz(3)\n  lockedAt           DateTime?\n  endedAt            DateTime?\n  balls              Ball[]\n  predictions        Prediction[]\n\n  @@id([matchId, cycle, innings, number])\n}\n\nmodel Player {\n  id          String @id @default(uuid())\n  name        String\n  team        String\n  batting     Ball[] @relation(\"Striker\")\n  bowling     Ball[] @relation(\"Bowler\")\n  nonStriking Ball[] @relation(\"Partner\")\n  dismissed   Ball[] @relation(\"Out\")\n}\n\nenum Dismissal {\n  BOWLED\n  CAUGHT\n  LBW\n  RUN_OUT\n  STUMPED\n  HIT_WICKET\n}\n\nmodel Ball {\n  matchId     String\n  seq         Int\n  cycle       Int\n  innings     Int\n  over        Int\n  parent      Over       @relation(fields: [matchId, cycle, innings, over], references: [matchId, cycle, innings, number])\n  strikerId   String\n  bowlerId    String\n  partnerId   String\n  dismissedId String?\n  striker     Player     @relation(\"Striker\", fields: [strikerId], references: [id])\n  partner     Player     @relation(\"Partner\", fields: [partnerId], references: [id])\n  bowler      Player     @relation(\"Bowler\", fields: [bowlerId], references: [id])\n  dismissed   Player?    @relation(\"Out\", fields: [dismissedId], references: [id])\n  dismissal   Dismissal?\n  batRuns     Int        @default(0)\n  wides       Int        @default(0)\n  noBalls     Int        @default(0)\n  byes        Int        @default(0)\n  legByes     Int        @default(0)\n  scoreAfter  Json\n  commentary  String?\n  createdAt   DateTime   @default(now())\n\n  @@id([matchId, seq])\n  @@index([matchId, cycle, innings, over, seq])\n}\n\nenum Bucket {\n  LOW    @map(\"0-5\")\n  MEDIUM @map(\"6-10\")\n  HIGH   @map(\"11+\")\n}\n\nmodel Prediction {\n  matchId   String\n  cycle     Int\n  innings   Int\n  over      Int\n  userId    String\n  parent    Over      @relation(fields: [matchId, cycle, innings, over], references: [matchId, cycle, innings, number])\n  user      User      @relation(fields: [userId], references: [id])\n  bucket    Bucket\n  points    Int?\n  scoredAt  DateTime?\n  createdAt DateTime  @default(now())\n\n  @@id([matchId, cycle, innings, over, userId])\n  @@index([matchId, cycle, userId])\n}\n\nenum Moderation {\n  PENDING\n  APPROVED\n  REJECTED\n}\n\nmodel ChatMessage {\n  id        String     @id @default(uuid())\n  userId    String\n  user      User       @relation(fields: [userId], references: [id])\n  matchId   String\n  cycle     Int\n  game      MatchCycle @relation(fields: [matchId, cycle], references: [matchId, cycle])\n  text      String\n  status    Moderation @default(PENDING)\n  createdAt DateTime   @default(now())\n\n  @@index([matchId, cycle, status, createdAt, id])\n}\n\nmodel MatchQuestion {\n  id        String     @id @default(uuid())\n  userId    String\n  user      User       @relation(fields: [userId], references: [id])\n  matchId   String\n  cycle     Int\n  game      MatchCycle @relation(fields: [matchId, cycle], references: [matchId, cycle])\n  asOfSeq   Int\n  question  String\n  answer    String?\n  createdAt DateTime   @default(now())\n\n  @@index([matchId, cycle, userId, createdAt])\n}\n\nmodel OutboxEvent {\n  id          String    @id @default(uuid())\n  position    BigInt    @unique @default(autoincrement())\n  topic       String\n  key         String\n  payload     Json\n  createdAt   DateTime  @default(now())\n  publishedAt DateTime?\n\n  @@index([publishedAt, position])\n}\n\nmodel ProcessedEvent {\n  groupId     String\n  eventId     String\n  processedAt DateTime @default(now())\n\n  @@id([groupId, eventId])\n}\n\nmodel Simulation {\n  matchId   String   @id\n  game      Match    @relation(fields: [matchId], references: [id], onDelete: Cascade)\n  status    String   @default(\"STOPPED\")\n  revision  Int      @default(0)\n  nextAt    DateTime @default(now()) @db.Timestamptz(3)\n  ballMs    Int      @default(3000)\n  windowMs  Int      @default(15000)\n  inningsMs Int      @default(30000)\n  breakMs   Int      @default(60000)\n  repeat    Boolean  @default(true)\n\n  @@index([status, nextAt])\n}\n",
    "runtimeDataModel": {
        "models": {},
        "enums": {},
        "types": {}
    },
    "parameterizationSchema": {
        "strings": [],
        "graph": ""
    }
};
config.runtimeDataModel = JSON.parse("{\"models\":{\"User\":{\"fields\":[{\"name\":\"id\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"clerkId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"email\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"name\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"imageUrl\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"role\",\"kind\":\"enum\",\"type\":\"Role\"},{\"name\":\"disabled\",\"kind\":\"scalar\",\"type\":\"Boolean\"},{\"name\":\"deletedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"createdAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"updatedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"clerkBlocked\",\"kind\":\"scalar\",\"type\":\"Boolean\"},{\"name\":\"clerkVersion\",\"kind\":\"scalar\",\"type\":\"BigInt\"},{\"name\":\"predictions\",\"kind\":\"object\",\"type\":\"Prediction\",\"relationName\":\"PredictionToUser\"},{\"name\":\"messages\",\"kind\":\"object\",\"type\":\"ChatMessage\",\"relationName\":\"ChatMessageToUser\"},{\"name\":\"questions\",\"kind\":\"object\",\"type\":\"MatchQuestion\",\"relationName\":\"MatchQuestionToUser\"}],\"dbName\":\"users\",\"schema\":null},\"Match\":{\"fields\":[{\"name\":\"id\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"lastSeq\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"currentCycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"snapshot\",\"kind\":\"scalar\",\"type\":\"Json\"},{\"name\":\"cycles\",\"kind\":\"object\",\"type\":\"MatchCycle\",\"relationName\":\"MatchToMatchCycle\"},{\"name\":\"simulation\",\"kind\":\"object\",\"type\":\"Simulation\",\"relationName\":\"MatchToSimulation\"}],\"dbName\":null,\"schema\":null},\"MatchCycle\":{\"fields\":[{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"cycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"match\",\"kind\":\"object\",\"type\":\"Match\",\"relationName\":\"MatchToMatchCycle\"},{\"name\":\"teamA\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"teamB\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"oversLimit\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"phase\",\"kind\":\"enum\",\"type\":\"Phase\"},{\"name\":\"startedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"endedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"result\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"innings\",\"kind\":\"object\",\"type\":\"Innings\",\"relationName\":\"InningsToMatchCycle\"},{\"name\":\"messages\",\"kind\":\"object\",\"type\":\"ChatMessage\",\"relationName\":\"ChatMessageToMatchCycle\"},{\"name\":\"questions\",\"kind\":\"object\",\"type\":\"MatchQuestion\",\"relationName\":\"MatchCycleToMatchQuestion\"}],\"dbName\":null,\"schema\":null},\"Innings\":{\"fields\":[{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"cycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"number\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"game\",\"kind\":\"object\",\"type\":\"MatchCycle\",\"relationName\":\"InningsToMatchCycle\"},{\"name\":\"battingTeam\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"target\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"runs\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"wickets\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"legalBalls\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"summary\",\"kind\":\"scalar\",\"type\":\"Json\"},{\"name\":\"endedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"overs\",\"kind\":\"object\",\"type\":\"Over\",\"relationName\":\"InningsToOver\"}],\"dbName\":null,\"schema\":null},\"Over\":{\"fields\":[{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"cycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"innings\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"number\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"parent\",\"kind\":\"object\",\"type\":\"Innings\",\"relationName\":\"InningsToOver\"},{\"name\":\"state\",\"kind\":\"enum\",\"type\":\"OverState\"},{\"name\":\"runs\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"legalBalls\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"predictionClosesAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"lockedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"endedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"balls\",\"kind\":\"object\",\"type\":\"Ball\",\"relationName\":\"BallToOver\"},{\"name\":\"predictions\",\"kind\":\"object\",\"type\":\"Prediction\",\"relationName\":\"OverToPrediction\"}],\"dbName\":null,\"schema\":null},\"Player\":{\"fields\":[{\"name\":\"id\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"name\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"team\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"batting\",\"kind\":\"object\",\"type\":\"Ball\",\"relationName\":\"Striker\"},{\"name\":\"bowling\",\"kind\":\"object\",\"type\":\"Ball\",\"relationName\":\"Bowler\"},{\"name\":\"nonStriking\",\"kind\":\"object\",\"type\":\"Ball\",\"relationName\":\"Partner\"},{\"name\":\"dismissed\",\"kind\":\"object\",\"type\":\"Ball\",\"relationName\":\"Out\"}],\"dbName\":null,\"schema\":null},\"Ball\":{\"fields\":[{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"seq\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"cycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"innings\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"over\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"parent\",\"kind\":\"object\",\"type\":\"Over\",\"relationName\":\"BallToOver\"},{\"name\":\"strikerId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"bowlerId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"partnerId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"dismissedId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"striker\",\"kind\":\"object\",\"type\":\"Player\",\"relationName\":\"Striker\"},{\"name\":\"partner\",\"kind\":\"object\",\"type\":\"Player\",\"relationName\":\"Partner\"},{\"name\":\"bowler\",\"kind\":\"object\",\"type\":\"Player\",\"relationName\":\"Bowler\"},{\"name\":\"dismissed\",\"kind\":\"object\",\"type\":\"Player\",\"relationName\":\"Out\"},{\"name\":\"dismissal\",\"kind\":\"enum\",\"type\":\"Dismissal\"},{\"name\":\"batRuns\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"wides\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"noBalls\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"byes\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"legByes\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"scoreAfter\",\"kind\":\"scalar\",\"type\":\"Json\"},{\"name\":\"commentary\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"createdAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"}],\"dbName\":null,\"schema\":null},\"Prediction\":{\"fields\":[{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"cycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"innings\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"over\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"userId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"parent\",\"kind\":\"object\",\"type\":\"Over\",\"relationName\":\"OverToPrediction\"},{\"name\":\"user\",\"kind\":\"object\",\"type\":\"User\",\"relationName\":\"PredictionToUser\"},{\"name\":\"bucket\",\"kind\":\"enum\",\"type\":\"Bucket\"},{\"name\":\"points\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"scoredAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"createdAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"}],\"dbName\":null,\"schema\":null},\"ChatMessage\":{\"fields\":[{\"name\":\"id\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"userId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"user\",\"kind\":\"object\",\"type\":\"User\",\"relationName\":\"ChatMessageToUser\"},{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"cycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"game\",\"kind\":\"object\",\"type\":\"MatchCycle\",\"relationName\":\"ChatMessageToMatchCycle\"},{\"name\":\"text\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"status\",\"kind\":\"enum\",\"type\":\"Moderation\"},{\"name\":\"createdAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"}],\"dbName\":null,\"schema\":null},\"MatchQuestion\":{\"fields\":[{\"name\":\"id\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"userId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"user\",\"kind\":\"object\",\"type\":\"User\",\"relationName\":\"MatchQuestionToUser\"},{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"cycle\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"game\",\"kind\":\"object\",\"type\":\"MatchCycle\",\"relationName\":\"MatchCycleToMatchQuestion\"},{\"name\":\"asOfSeq\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"question\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"answer\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"createdAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"}],\"dbName\":null,\"schema\":null},\"OutboxEvent\":{\"fields\":[{\"name\":\"id\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"position\",\"kind\":\"scalar\",\"type\":\"BigInt\"},{\"name\":\"topic\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"key\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"payload\",\"kind\":\"scalar\",\"type\":\"Json\"},{\"name\":\"createdAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"publishedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"}],\"dbName\":null,\"schema\":null},\"ProcessedEvent\":{\"fields\":[{\"name\":\"groupId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"eventId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"processedAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"}],\"dbName\":null,\"schema\":null},\"Simulation\":{\"fields\":[{\"name\":\"matchId\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"game\",\"kind\":\"object\",\"type\":\"Match\",\"relationName\":\"MatchToSimulation\"},{\"name\":\"status\",\"kind\":\"scalar\",\"type\":\"String\"},{\"name\":\"revision\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"nextAt\",\"kind\":\"scalar\",\"type\":\"DateTime\"},{\"name\":\"ballMs\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"windowMs\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"inningsMs\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"breakMs\",\"kind\":\"scalar\",\"type\":\"Int\"},{\"name\":\"repeat\",\"kind\":\"scalar\",\"type\":\"Boolean\"}],\"dbName\":null,\"schema\":null}},\"enums\":{},\"types\":{}}");
config.parameterizationSchema = {
    strings: JSON.parse("[\"where\",\"orderBy\",\"cursor\",\"cycles\",\"game\",\"simulation\",\"_count\",\"match\",\"innings\",\"user\",\"messages\",\"questions\",\"overs\",\"parent\",\"batting\",\"bowling\",\"nonStriking\",\"dismissed\",\"striker\",\"partner\",\"bowler\",\"balls\",\"predictions\",\"User.findUnique\",\"User.findUniqueOrThrow\",\"User.findFirst\",\"User.findFirstOrThrow\",\"User.findMany\",\"data\",\"User.createOne\",\"User.createMany\",\"User.createManyAndReturn\",\"User.updateOne\",\"User.updateMany\",\"User.updateManyAndReturn\",\"create\",\"update\",\"User.upsertOne\",\"User.deleteOne\",\"User.deleteMany\",\"having\",\"_avg\",\"_sum\",\"_min\",\"_max\",\"User.groupBy\",\"User.aggregate\",\"Match.findUnique\",\"Match.findUniqueOrThrow\",\"Match.findFirst\",\"Match.findFirstOrThrow\",\"Match.findMany\",\"Match.createOne\",\"Match.createMany\",\"Match.createManyAndReturn\",\"Match.updateOne\",\"Match.updateMany\",\"Match.updateManyAndReturn\",\"Match.upsertOne\",\"Match.deleteOne\",\"Match.deleteMany\",\"Match.groupBy\",\"Match.aggregate\",\"MatchCycle.findUnique\",\"MatchCycle.findUniqueOrThrow\",\"MatchCycle.findFirst\",\"MatchCycle.findFirstOrThrow\",\"MatchCycle.findMany\",\"MatchCycle.createOne\",\"MatchCycle.createMany\",\"MatchCycle.createManyAndReturn\",\"MatchCycle.updateOne\",\"MatchCycle.updateMany\",\"MatchCycle.updateManyAndReturn\",\"MatchCycle.upsertOne\",\"MatchCycle.deleteOne\",\"MatchCycle.deleteMany\",\"MatchCycle.groupBy\",\"MatchCycle.aggregate\",\"Innings.findUnique\",\"Innings.findUniqueOrThrow\",\"Innings.findFirst\",\"Innings.findFirstOrThrow\",\"Innings.findMany\",\"Innings.createOne\",\"Innings.createMany\",\"Innings.createManyAndReturn\",\"Innings.updateOne\",\"Innings.updateMany\",\"Innings.updateManyAndReturn\",\"Innings.upsertOne\",\"Innings.deleteOne\",\"Innings.deleteMany\",\"Innings.groupBy\",\"Innings.aggregate\",\"Over.findUnique\",\"Over.findUniqueOrThrow\",\"Over.findFirst\",\"Over.findFirstOrThrow\",\"Over.findMany\",\"Over.createOne\",\"Over.createMany\",\"Over.createManyAndReturn\",\"Over.updateOne\",\"Over.updateMany\",\"Over.updateManyAndReturn\",\"Over.upsertOne\",\"Over.deleteOne\",\"Over.deleteMany\",\"Over.groupBy\",\"Over.aggregate\",\"Player.findUnique\",\"Player.findUniqueOrThrow\",\"Player.findFirst\",\"Player.findFirstOrThrow\",\"Player.findMany\",\"Player.createOne\",\"Player.createMany\",\"Player.createManyAndReturn\",\"Player.updateOne\",\"Player.updateMany\",\"Player.updateManyAndReturn\",\"Player.upsertOne\",\"Player.deleteOne\",\"Player.deleteMany\",\"Player.groupBy\",\"Player.aggregate\",\"Ball.findUnique\",\"Ball.findUniqueOrThrow\",\"Ball.findFirst\",\"Ball.findFirstOrThrow\",\"Ball.findMany\",\"Ball.createOne\",\"Ball.createMany\",\"Ball.createManyAndReturn\",\"Ball.updateOne\",\"Ball.updateMany\",\"Ball.updateManyAndReturn\",\"Ball.upsertOne\",\"Ball.deleteOne\",\"Ball.deleteMany\",\"Ball.groupBy\",\"Ball.aggregate\",\"Prediction.findUnique\",\"Prediction.findUniqueOrThrow\",\"Prediction.findFirst\",\"Prediction.findFirstOrThrow\",\"Prediction.findMany\",\"Prediction.createOne\",\"Prediction.createMany\",\"Prediction.createManyAndReturn\",\"Prediction.updateOne\",\"Prediction.updateMany\",\"Prediction.updateManyAndReturn\",\"Prediction.upsertOne\",\"Prediction.deleteOne\",\"Prediction.deleteMany\",\"Prediction.groupBy\",\"Prediction.aggregate\",\"ChatMessage.findUnique\",\"ChatMessage.findUniqueOrThrow\",\"ChatMessage.findFirst\",\"ChatMessage.findFirstOrThrow\",\"ChatMessage.findMany\",\"ChatMessage.createOne\",\"ChatMessage.createMany\",\"ChatMessage.createManyAndReturn\",\"ChatMessage.updateOne\",\"ChatMessage.updateMany\",\"ChatMessage.updateManyAndReturn\",\"ChatMessage.upsertOne\",\"ChatMessage.deleteOne\",\"ChatMessage.deleteMany\",\"ChatMessage.groupBy\",\"ChatMessage.aggregate\",\"MatchQuestion.findUnique\",\"MatchQuestion.findUniqueOrThrow\",\"MatchQuestion.findFirst\",\"MatchQuestion.findFirstOrThrow\",\"MatchQuestion.findMany\",\"MatchQuestion.createOne\",\"MatchQuestion.createMany\",\"MatchQuestion.createManyAndReturn\",\"MatchQuestion.updateOne\",\"MatchQuestion.updateMany\",\"MatchQuestion.updateManyAndReturn\",\"MatchQuestion.upsertOne\",\"MatchQuestion.deleteOne\",\"MatchQuestion.deleteMany\",\"MatchQuestion.groupBy\",\"MatchQuestion.aggregate\",\"OutboxEvent.findUnique\",\"OutboxEvent.findUniqueOrThrow\",\"OutboxEvent.findFirst\",\"OutboxEvent.findFirstOrThrow\",\"OutboxEvent.findMany\",\"OutboxEvent.createOne\",\"OutboxEvent.createMany\",\"OutboxEvent.createManyAndReturn\",\"OutboxEvent.updateOne\",\"OutboxEvent.updateMany\",\"OutboxEvent.updateManyAndReturn\",\"OutboxEvent.upsertOne\",\"OutboxEvent.deleteOne\",\"OutboxEvent.deleteMany\",\"OutboxEvent.groupBy\",\"OutboxEvent.aggregate\",\"ProcessedEvent.findUnique\",\"ProcessedEvent.findUniqueOrThrow\",\"ProcessedEvent.findFirst\",\"ProcessedEvent.findFirstOrThrow\",\"ProcessedEvent.findMany\",\"ProcessedEvent.createOne\",\"ProcessedEvent.createMany\",\"ProcessedEvent.createManyAndReturn\",\"ProcessedEvent.updateOne\",\"ProcessedEvent.updateMany\",\"ProcessedEvent.updateManyAndReturn\",\"ProcessedEvent.upsertOne\",\"ProcessedEvent.deleteOne\",\"ProcessedEvent.deleteMany\",\"ProcessedEvent.groupBy\",\"ProcessedEvent.aggregate\",\"Simulation.findUnique\",\"Simulation.findUniqueOrThrow\",\"Simulation.findFirst\",\"Simulation.findFirstOrThrow\",\"Simulation.findMany\",\"Simulation.createOne\",\"Simulation.createMany\",\"Simulation.createManyAndReturn\",\"Simulation.updateOne\",\"Simulation.updateMany\",\"Simulation.updateManyAndReturn\",\"Simulation.upsertOne\",\"Simulation.deleteOne\",\"Simulation.deleteMany\",\"Simulation.groupBy\",\"Simulation.aggregate\",\"AND\",\"OR\",\"NOT\",\"matchId\",\"status\",\"revision\",\"nextAt\",\"ballMs\",\"windowMs\",\"inningsMs\",\"breakMs\",\"repeat\",\"equals\",\"not\",\"in\",\"notIn\",\"lt\",\"lte\",\"gt\",\"gte\",\"contains\",\"startsWith\",\"endsWith\",\"groupId\",\"eventId\",\"processedAt\",\"groupId_eventId\",\"id\",\"position\",\"topic\",\"key\",\"payload\",\"createdAt\",\"publishedAt\",\"string_contains\",\"string_starts_with\",\"string_ends_with\",\"array_starts_with\",\"array_ends_with\",\"array_contains\",\"userId\",\"cycle\",\"asOfSeq\",\"question\",\"answer\",\"text\",\"Moderation\",\"over\",\"Bucket\",\"bucket\",\"points\",\"scoredAt\",\"seq\",\"strikerId\",\"bowlerId\",\"partnerId\",\"dismissedId\",\"Dismissal\",\"dismissal\",\"batRuns\",\"wides\",\"noBalls\",\"byes\",\"legByes\",\"scoreAfter\",\"commentary\",\"name\",\"team\",\"every\",\"some\",\"none\",\"number\",\"OverState\",\"state\",\"runs\",\"legalBalls\",\"predictionClosesAt\",\"lockedAt\",\"endedAt\",\"battingTeam\",\"target\",\"wickets\",\"summary\",\"teamA\",\"teamB\",\"oversLimit\",\"Phase\",\"phase\",\"startedAt\",\"result\",\"lastSeq\",\"currentCycle\",\"snapshot\",\"clerkId\",\"email\",\"imageUrl\",\"Role\",\"role\",\"disabled\",\"deletedAt\",\"updatedAt\",\"clerkBlocked\",\"clerkVersion\",\"matchId_seq\",\"matchId_cycle_innings_number\",\"matchId_cycle_number\",\"matchId_cycle\",\"matchId_cycle_innings_over_userId\",\"is\",\"isNot\",\"connectOrCreate\",\"upsert\",\"createMany\",\"set\",\"disconnect\",\"delete\",\"connect\",\"updateMany\",\"deleteMany\",\"increment\",\"decrement\",\"multiply\",\"divide\"]"),
    graph: "2waFAdABEgoAALkDACALAAC6AwAgFgAAuAMAIO8BAAC1AwAw8AEAADkAEPEBAAC1AwAwigIBAAAAAY8CQAD3AgAhsQIBALYDACHMAgEAAAABzQIBAAAAAc4CAQC2AwAh0AIAALcD0AIi0QIgAPgCACHSAkAAigMAIdMCQAD3AgAh1AIgAPgCACHVAgQAiAMAIQEAAAABACAOCAIA9gIAIQkAAMYDACANAAC-AwAg7wEAANMDADDwAQAAAwAQ8QEAANMDADDyAQEA9QIAIY8CQAD3AgAhlwIBAPUCACGYAgIA9gIAIZ4CAgD2AgAhoAIAANQDoAIioQICAMwDACGiAkAAigMAIQQJAAD_BQAgDQAA_AUAIKECAADkAwAgogIAAOQDACAPCAIA9gIAIQkAAMYDACANAAC-AwAg7wEAANMDADDwAQAAAwAQ8QEAANMDADDyAQEA9QIAIY8CQAD3AgAhlwIBAPUCACGYAgIA9gIAIZ4CAgD2AgAhoAIAANQDoAIioQICAMwDACGiAkAAigMAIdoCAADSAwAgAwAAAAMAIAEAAAQAMAIAAAUAIBAHAAD5AgAgCAAA0QMAIAoAALkDACALAAC6AwAg7wEAAM8DADDwAQAABwAQ8QEAAM8DADDyAQEA9QIAIZgCAgD2AgAhvQJAAIoDACHCAgEA9QIAIcMCAQD1AgAhxAICAPYCACHGAgAA0APGAiLHAkAA9wIAIcgCAQC2AwAhBgcAAOADACAIAACCBgAgCgAA-gUAIAsAAPsFACC9AgAA5AMAIMgCAADkAwAgEQcAAPkCACAIAADRAwAgCgAAuQMAIAsAALoDACDvAQAAzwMAMPABAAAHABDxAQAAzwMAMPIBAQD1AgAhmAICAPYCACG9AkAAigMAIcICAQD1AgAhwwIBAPUCACHEAgIA9gIAIcYCAADQA8YCIscCQAD3AgAhyAIBALYDACHZAgAAzgMAIAMAAAAHACABAAAIADACAAAJACANBAAA-QIAIO8BAAD0AgAw8AEAAAsAEPEBAAD0AgAw8gEBAPUCACHzAQEA9QIAIfQBAgD2AgAh9QFAAPcCACH2AQIA9gIAIfcBAgD2AgAh-AECAPYCACH5AQIA9gIAIfoBIAD4AgAhAQAAAAsAIAEAAAAHACAPBAAAxwMAIAwAAM0DACDvAQAAywMAMPABAAAOABDxAQAAywMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAgBQQAAIAGACAMAACBBgAgvQIAAOQDACC_AgAA5AMAIMECAADkAwAgEAQAAMcDACAMAADNAwAg7wEAAMsDADDwAQAADgAQ8QEAAMsDADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG5AgIA9gIAIboCAgD2AgAhvQJAAIoDACG-AgEA9QIAIb8CAgDMAwAhwAICAPYCACHBAgAArgMAINgCAADKAwAgAwAAAA4AIAEAAA8AMAIAABAAIAwEAADHAwAgCQAAxgMAIO8BAADIAwAw8AEAABIAEPEBAADIAwAw8gEBAPUCACHzAQAAyQOeAiKKAgEA9QIAIY8CQAD3AgAhlwIBAPUCACGYAgIA9gIAIZwCAQD1AgAhAgQAAIAGACAJAAD_BQAgDAQAAMcDACAJAADGAwAg7wEAAMgDADDwAQAAEgAQ8QEAAMgDADDyAQEA9QIAIfMBAADJA54CIooCAQAAAAGPAkAA9wIAIZcCAQD1AgAhmAICAPYCACGcAgEA9QIAIQMAAAASACABAAATADACAAAUACANBAAAxwMAIAkAAMYDACDvAQAAxQMAMPABAAAWABDxAQAAxQMAMPIBAQD1AgAhigIBAPUCACGPAkAA9wIAIZcCAQD1AgAhmAICAPYCACGZAgIA9gIAIZoCAQD1AgAhmwIBALYDACEDBAAAgAYAIAkAAP8FACCbAgAA5AMAIA0EAADHAwAgCQAAxgMAIO8BAADFAwAw8AEAABYAEPEBAADFAwAw8gEBAPUCACGKAgEAAAABjwJAAPcCACGXAgEA9QIAIZgCAgD2AgAhmQICAPYCACGaAgEA9QIAIZsCAQC2AwAhAwAAABYAIAEAABcAMAIAABgAIAEAAAAOACABAAAAEgAgAQAAABYAIBAIAgD2AgAhDQAAxAMAIBUAAKADACAWAAC4AwAg7wEAAMIDADDwAQAAHQAQ8QEAAMIDADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG4AgAAwwO4AiK5AgIA9gIAIboCAgD2AgAhuwJAAIoDACG8AkAAigMAIb0CQACKAwAhBg0AAP4FACAVAADNBAAgFgAA-QUAILsCAADkAwAgvAIAAOQDACC9AgAA5AMAIBEIAgD2AgAhDQAAxAMAIBUAAKADACAWAAC4AwAg7wEAAMIDADDwAQAAHQAQ8QEAAMIDADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG4AgAAwwO4AiK5AgIA9gIAIboCAgD2AgAhuwJAAIoDACG8AkAAigMAIb0CQACKAwAh1wIAAMEDACADAAAAHQAgAQAAHgAwAgAAHwAgAQAAAB0AIBoIAgD2AgAhDQAAvgMAIBEAAMADACASAAC_AwAgEwAAvwMAIBQAAL8DACDvAQAAvAMAMPABAAAiABDxAQAAvAMAMPIBAQD1AgAhjwJAAPcCACGYAgIA9gIAIZ4CAgD2AgAhowICAPYCACGkAgEA9QIAIaUCAQD1AgAhpgIBAPUCACGnAgEAtgMAIakCAAC9A6kCI6oCAgD2AgAhqwICAPYCACGsAgIA9gIAIa0CAgD2AgAhrgICAPYCACGvAgAAiQMAILACAQC2AwAhCA0AAPwFACARAAD9BQAgEgAA_QUAIBMAAP0FACAUAAD9BQAgpwIAAOQDACCpAgAA5AMAILACAADkAwAgGwgCAPYCACENAAC-AwAgEQAAwAMAIBIAAL8DACATAAC_AwAgFAAAvwMAIO8BAAC8AwAw8AEAACIAEPEBAAC8AwAw8gEBAPUCACGPAkAA9wIAIZgCAgD2AgAhngICAPYCACGjAgIA9gIAIaQCAQD1AgAhpQIBAPUCACGmAgEA9QIAIacCAQC2AwAhqQIAAL0DqQIjqgICAPYCACGrAgIA9gIAIawCAgD2AgAhrQICAPYCACGuAgIA9gIAIa8CAACJAwAgsAIBALYDACHWAgAAuwMAIAMAAAAiACABAAAjADACAAAkACADAAAAIgAgAQAAIwAwAgAAJAAgAwAAACIAIAEAACMAMAIAACQAIAMAAAAiACABAAAjADACAAAkACADAAAAIgAgAQAAIwAwAgAAJAAgAQAAACIAIAEAAAAiACABAAAAIgAgAQAAACIAIAoOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACEBAAAALgAgAwAAAAMAIAEAAAQAMAIAAAUAIAEAAAAiACABAAAAAwAgAwAAABIAIAEAABMAMAIAABQAIAMAAAAWACABAAAXADACAAAYACABAAAAAwAgAQAAABIAIAEAAAAWACABAAAAAQAgEgoAALkDACALAAC6AwAgFgAAuAMAIO8BAAC1AwAw8AEAADkAEPEBAAC1AwAwigIBAPUCACGPAkAA9wIAIbECAQC2AwAhzAIBAPUCACHNAgEA9QIAIc4CAQC2AwAh0AIAALcD0AIi0QIgAPgCACHSAkAAigMAIdMCQAD3AgAh1AIgAPgCACHVAgQAiAMAIQYKAAD6BQAgCwAA-wUAIBYAAPkFACCxAgAA5AMAIM4CAADkAwAg0gIAAOQDACADAAAAOQAgAQAAOgAwAgAAAQAgAwAAADkAIAEAADoAMAIAAAEAIAMAAAA5ACABAAA6ADACAAABACAPCgAA9wUAIAsAAPgFACAWAAD2BQAgigIBAAAAAY8CQAAAAAGxAgEAAAABzAIBAAAAAc0CAQAAAAHOAgEAAAAB0AIAAADQAgLRAiAAAAAB0gJAAAAAAdMCQAAAAAHUAiAAAAAB1QIEAAAAAQEcAAA-ACAMigIBAAAAAY8CQAAAAAGxAgEAAAABzAIBAAAAAc0CAQAAAAHOAgEAAAAB0AIAAADQAgLRAiAAAAAB0gJAAAAAAdMCQAAAAAHUAiAAAAAB1QIEAAAAAQEcAABAADABHAAAQAAwDwoAANkFACALAADaBQAgFgAA2AUAIIoCAQDaAwAhjwJAANwDACGxAgEA8QMAIcwCAQDaAwAhzQIBANoDACHOAgEA8QMAIdACAADXBdACItECIADdAwAh0gJAAOsDACHTAkAA3AMAIdQCIADdAwAh1QIEAOoDACECAAAAAQAgHAAAQwAgDIoCAQDaAwAhjwJAANwDACGxAgEA8QMAIcwCAQDaAwAhzQIBANoDACHOAgEA8QMAIdACAADXBdACItECIADdAwAh0gJAAOsDACHTAkAA3AMAIdQCIADdAwAh1QIEAOoDACECAAAAOQAgHAAARQAgAgAAADkAIBwAAEUAIAMAAAABACAjAAA-ACAkAABDACABAAAAAQAgAQAAADkAIAgGAADSBQAgKQAA0wUAICoAANYFACArAADVBQAgLAAA1AUAILECAADkAwAgzgIAAOQDACDSAgAA5AMAIA_vAQAAsQMAMPABAABMABDxAQAAsQMAMIoCAQDnAgAhjwJAAOkCACGxAgEAjAMAIcwCAQDnAgAhzQIBAOcCACHOAgEAjAMAIdACAACyA9ACItECIADqAgAh0gJAAIADACHTAkAA6QIAIdQCIADqAgAh1QIEAP4CACEDAAAAOQAgAQAASwAwKAAATAAgAwAAADkAIAEAADoAMAIAAAEAIAkDAACvAwAgBQAAsAMAIO8BAACtAwAw8AEAAFIAEPEBAACtAwAwigIBAAAAAckCAgD2AgAhygICAPYCACHLAgAArgMAIAEAAABPACABAAAATwAgCQMAAK8DACAFAACwAwAg7wEAAK0DADDwAQAAUgAQ8QEAAK0DADCKAgEA9QIAIckCAgD2AgAhygICAPYCACHLAgAArgMAIAMDAADQBQAgBQAA0QUAIMsCAADkAwAgAwAAAFIAIAEAAFMAMAIAAE8AIAMAAABSACABAABTADACAABPACADAAAAUgAgAQAAUwAwAgAATwAgBgMAAM4FACAFAADPBQAgigIBAAAAAckCAgAAAAHKAgIAAAABywKAAAAAAQEcAABXACAEigIBAAAAAckCAgAAAAHKAgIAAAABywKAAAAAAQEcAABZADABHAAAWQAwBgMAALsFACAFAAC8BQAgigIBANoDACHJAgIA2wMAIcoCAgDbAwAhywKAAAAAAQIAAABPACAcAABcACAEigIBANoDACHJAgIA2wMAIcoCAgDbAwAhywKAAAAAAQIAAABSACAcAABeACACAAAAUgAgHAAAXgAgAwAAAE8AICMAAFcAICQAAFwAIAEAAABPACABAAAAUgAgBgYAALYFACApAAC3BQAgKgAAugUAICsAALkFACAsAAC4BQAgywIAAOQDACAH7wEAAKwDADDwAQAAZQAQ8QEAAKwDADCKAgEA5wIAIckCAgDoAgAhygICAOgCACHLAgAApgMAIAMAAABSACABAABkADAoAABlACADAAAAUgAgAQAAUwAwAgAATwAgAQAAAAkAIAEAAAAJACADAAAABwAgAQAACAAwAgAACQAgAwAAAAcAIAEAAAgAMAIAAAkAIAMAAAAHACABAAAIADACAAAJACANBwAAsgUAIAgAALMFACAKAAC0BQAgCwAAtQUAIPIBAQAAAAGYAgIAAAABvQJAAAAAAcICAQAAAAHDAgEAAAABxAICAAAAAcYCAAAAxgICxwJAAAAAAcgCAQAAAAEBHAAAbQAgCfIBAQAAAAGYAgIAAAABvQJAAAAAAcICAQAAAAHDAgEAAAABxAICAAAAAcYCAAAAxgICxwJAAAAAAcgCAQAAAAEBHAAAbwAwARwAAG8AMA0HAACKBQAgCAAAiwUAIAoAAIwFACALAACNBQAg8gEBANoDACGYAgIA2wMAIb0CQADrAwAhwgIBANoDACHDAgEA2gMAIcQCAgDbAwAhxgIAAIkFxgIixwJAANwDACHIAgEA8QMAIQIAAAAJACAcAAByACAJ8gEBANoDACGYAgIA2wMAIb0CQADrAwAhwgIBANoDACHDAgEA2gMAIcQCAgDbAwAhxgIAAIkFxgIixwJAANwDACHIAgEA8QMAIQIAAAAHACAcAAB0ACACAAAABwAgHAAAdAAgAwAAAAkAICMAAG0AICQAAHIAIAEAAAAJACABAAAABwAgBwYAAIQFACApAACFBQAgKgAAiAUAICsAAIcFACAsAACGBQAgvQIAAOQDACDIAgAA5AMAIAzvAQAAqAMAMPABAAB7ABDxAQAAqAMAMPIBAQDnAgAhmAICAOgCACG9AkAAgAMAIcICAQDnAgAhwwIBAOcCACHEAgIA6AIAIcYCAACpA8YCIscCQADpAgAhyAIBAIwDACEDAAAABwAgAQAAegAwKAAAewAgAwAAAAcAIAEAAAgAMAIAAAkAIAEAAAAQACABAAAAEAAgAwAAAA4AIAEAAA8AMAIAABAAIAMAAAAOACABAAAPADACAAAQACADAAAADgAgAQAADwAwAgAAEAAgDAQAAIIFACAMAACDBQAg8gEBAAAAAZgCAgAAAAG2AgIAAAABuQICAAAAAboCAgAAAAG9AkAAAAABvgIBAAAAAb8CAgAAAAHAAgIAAAABwQKAAAAAAQEcAACDAQAgCvIBAQAAAAGYAgIAAAABtgICAAAAAbkCAgAAAAG6AgIAAAABvQJAAAAAAb4CAQAAAAG_AgIAAAABwAICAAAAAcECgAAAAAEBHAAAhQEAMAEcAACFAQAwDAQAAPQEACAMAAD1BAAg8gEBANoDACGYAgIA2wMAIbYCAgDbAwAhuQICANsDACG6AgIA2wMAIb0CQADrAwAhvgIBANoDACG_AgIAhgQAIcACAgDbAwAhwQKAAAAAAQIAAAAQACAcAACIAQAgCvIBAQDaAwAhmAICANsDACG2AgIA2wMAIbkCAgDbAwAhugICANsDACG9AkAA6wMAIb4CAQDaAwAhvwICAIYEACHAAgIA2wMAIcECgAAAAAECAAAADgAgHAAAigEAIAIAAAAOACAcAACKAQAgAwAAABAAICMAAIMBACAkAACIAQAgAQAAABAAIAEAAAAOACAIBgAA7wQAICkAAPAEACAqAADzBAAgKwAA8gQAICwAAPEEACC9AgAA5AMAIL8CAADkAwAgwQIAAOQDACAN7wEAAKUDADDwAQAAkQEAEPEBAAClAwAw8gEBAOcCACGYAgIA6AIAIbYCAgDoAgAhuQICAOgCACG6AgIA6AIAIb0CQACAAwAhvgIBAOcCACG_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_AgAgsAIBAIwDACEDAAAAIgAgAQAA1gEAMCgAANcBACADAAAAIgAgAQAAIwAwAgAAJAAgAQAAAAUAIAEAAAAFACADAAAAAwAgAQAABAAwAgAABQAgAwAAAAMAIAEAAAQAMAIAAAUAIAMAAAADACABAAAEADACAAAFACALCAIAAAABCQAAigQAIA0AAIkEACDyAQEAAAABjwJAAAAAAZcCAQAAAAGYAgIAAAABngICAAAAAaACAAAAoAICoQICAAAAAaICQAAAAAEBHAAA3wEAIAkIAgAAAAHyAQEAAAABjwJAAAAAAZcCAQAAAAGYAgIAAAABngICAAAAAaACAAAAoAICoQICAAAAAaICQAAAAAEBHAAA4QEAMAEcAADhAQAwCwgCANsDACEJAACIBAAgDQAAhwQAIPIBAQDaAwAhjwJAANwDACGXAgEA2gMAIZgCAgDbAwAhngICANsDACGgAgAAhQSgAiKhAgIAhgQAIaICQADrAwAhAgAAAAUAIBwAAOQBACAJCAIA2wMAIfIBAQDaAwAhjwJAANwDACGXAgEA2gMAIZgCAgDbAwAhngICANsDACGgAgAAhQSgAiKhAgIAhgQAIaICQADrAwAhAgAAAAMAIBwAAOYBACACAAAAAwAgHAAA5gEAIAMAAAAFACAjAADfAQAgJAAA5AEAIAEAAAAFACABAAAAAwAgBwYAAIAEACApAACBBAAgKgAAhAQAICsAAIMEACAsAACCBAAgoQIAAOQDACCiAgAA5AMAIAwIAgDoAgAh7wEAAJMDADDwAQAA7QEAEPEBAACTAwAw8gEBAOcCACGPAkAA6QIAIZcCAQDnAgAhmAICAOgCACGeAgIA6AIAIaACAACUA6ACIqECAgCVAwAhogJAAIADACEDAAAAAwAgAQAA7AEAMCgAAO0BACADAAAAAwAgAQAABAAwAgAABQAgAQAAABQAIAEAAAAUACADAAAAEgAgAQAAEwAwAgAAFAAgAwAAABIAIAEAABMAMAIAABQAIAMAAAASACABAAATADACAAAUACAJBAAA_wMAIAkAAP4DACDyAQEAAAAB8wEAAACeAgKKAgEAAAABjwJAAAAAAZcCAQAAAAGYAgIAAAABnAIBAAAAAQEcAAD1AQAgB_IBAQAAAAHzAQAAAJ4CAooCAQAAAAGPAkAAAAABlwIBAAAAAZgCAgAAAAGcAgEAAAABARwAAPcBADABHAAA9wEAMAkEAAD9AwAgCQAA_AMAIPIBAQDaAwAh8wEAAPsDngIiigIBANoDACGPAkAA3AMAIZcCAQDaAwAhmAICANsDACGcAgEA2gMAIQIAAAAUACAcAAD6AQAgB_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_QIAMPABAACyAgAQ8QEAAP0CADCKAgEA5wIAIYsCBAD-AgAhjAIBAOcCACGNAgEA5wIAIY4CAAD_AgAgjwJAAOkCACGQAkAAgAMAIQMAAACfAgAgAQAAsQIAMCgAALICACADAAAAnwIAIAEAAKACADACAACcAgAgB-8BAAD7AgAw8AEAALgCABDxAQAA-wIAMIYCAQD1AgAhhwIBAPUCACGIAkAA9wIAIYkCAAD8AgAgAQAAALUCACABAAAAtQIAIAbvAQAA-wIAMPABAAC4AgAQ8QEAAPsCADCGAgEA9QIAIYcCAQD1AgAhiAJAAPcCACEAAwAAALgCACABAAC5AgAwAgAAtQIAIAMAAAC4AgAgAQAAuQIAMAIAALUCACADAAAAuAIAIAEAALkCADACAAC1AgAgA4YCAQAAAAGHAgEAAAABiAJAAAAAAQEcAAC9AgAgA4YCAQAAAAGHAgEAAAABiAJAAAAAAQEcAAC_AgAwARwAAL8CADADhgIBANoDACGHAgEA2gMAIYgCQADcAwAhAgAAALUCACAcAADCAgAgA4YCAQDaAwAhhwIBANoDACGIAkAA3AMAIQIAAAC4AgAgHAAAxAIAIAIAAAC4AgAgHAAAxAIAIAMAAAC1AgAgIwAAvQIAICQAAMICACABAAAAtQIAIAEAAAC4AgAgAwYAAOEDACArAADjAwAgLAAA4gMAIAbvAQAA-gIAMPABAADLAgAQ8QEAAPoCADCGAgEA5wIAIYcCAQDnAgAhiAJAAOkCACEDAAAAuAIAIAEAAMoCADAoAADLAgAgAwAAALgCACABAAC5AgAwAgAAtQIAIA0EAAD5AgAg7wEAAPQCADDwAQAACwAQ8QEAAPQCADDyAQEAAAAB8wEBAPUCACH0AQIA9gIAIfUBQAD3AgAh9gECAPYCACH3AQIA9gIAIfgBAgD2AgAh-QECAPYCACH6ASAA-AIAIQEAAADOAgAgAQAAAM4CACABBAAA4AMAIAMAAAALACABAADRAgAwAgAAzgIAIAMAAAALACABAADRAgAwAgAAzgIAIAMAAAALACABAADRAgAwAgAAzgIAIAoEAADfAwAg8gEBAAAAAfMBAQAAAAH0AQIAAAAB9QFAAAAAAfYBAgAAAAH3AQIAAAAB-AECAAAAAfkBAgAAAAH6ASAAAAABARwAANUCACAJ8gEBAAAAAfMBAQAAAAH0AQIAAAAB9QFAAAAAAfYBAgAAAAH3AQIAAAAB-AECAAAAAfkBAgAAAAH6ASAAAAABARwAANcCADABHAAA1wIAMAoEAADeAwAg8gEBANoDACHzAQEA2gMAIfQBAgDbAwAh9QFAANwDACH2AQIA2wMAIfcBAgDbAwAh-AECANsDACH5AQIA2wMAIfoBIADdAwAhAgAAAM4CACAcAADaAgAgCfIBAQDaAwAh8wEBANoDACH0AQIA2wMAIfUBQADcAwAh9gECANsDACH3AQIA2wMAIfgBAgDbAwAh-QECANsDACH6ASAA3QMAIQIAAAALACAcAADcAgAgAgAAAAsAIBwAANwCACADAAAAzgIAICMAANUCACAkAADaAgAgAQAAAM4CACABAAAACwAgBQYAANUDACApAADWAwAgKgAA2QMAICsAANgDACAsAADXAwAgDO8BAADmAgAw8AEAAOMCABDxAQAA5gIAMPIBAQDnAgAh8wEBAOcCACH0AQIA6AIAIfUBQADpAgAh9gECAOgCACH3AQIA6AIAIfgBAgDoAgAh-QECAOgCACH6ASAA6gIAIQMAAAALACABAADiAgAwKAAA4wIAIAMAAAALACABAADRAgAwAgAAzgIAIAzvAQAA5gIAMPABAADjAgAQ8QEAAOYCADDyAQEA5wIAIfMBAQDnAgAh9AECAOgCACH1AUAA6QIAIfYBAgDoAgAh9wECAOgCACH4AQIA6AIAIfkBAgDoAgAh-gEgAOoCACEOBgAA7AIAICsAAPMCACAsAADzAgAg-wEBAAAAAfwBAQDyAgAh_QEBAAAABP4BAQAAAAT_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABDQYAAOwCACApAADxAgAgKgAA7AIAICsAAOwCACAsAADsAgAg-wECAAAAAfwBAgDwAgAh_QECAAAABP4BAgAAAAT_AQIAAAABgAICAAAAAYECAgAAAAGCAgIAAAABCwYAAOwCACArAADvAgAgLAAA7wIAIPsBQAAAAAH8AUAA7gIAIf0BQAAAAAT-AUAAAAAE_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQUGAADsAgAgKwAA7QIAICwAAO0CACD7ASAAAAAB_AEgAOsCACEFBgAA7AIAICsAAO0CACAsAADtAgAg-wEgAAAAAfwBIADrAgAhCPsBAgAAAAH8AQIA7AIAIf0BAgAAAAT-AQIAAAAE_wECAAAAAYACAgAAAAGBAgIAAAABggICAAAAAQL7ASAAAAAB_AEgAO0CACELBgAA7AIAICsAAO8CACAsAADvAgAg-wFAAAAAAfwBQADuAgAh_QFAAAAABP4BQAAAAAT_AUAAAAABgAJAAAAAAYECQAAAAAGCAkAAAAABCPsBQAAAAAH8AUAA7wIAIf0BQAAAAAT-AUAAAAAE_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQ0GAADsAgAgKQAA8QIAICoAAOwCACArAADsAgAgLAAA7AIAIPsBAgAAAAH8AQIA8AIAIf0BAgAAAAT-AQIAAAAE_wECAAAAAYACAgAAAAGBAgIAAAABggICAAAAAQj7AQgAAAAB_AEIAPECACH9AQgAAAAE_gEIAAAABP8BCAAAAAGAAggAAAABgQIIAAAAAYICCAAAAAEOBgAA7AIAICsAAPMCACAsAADzAgAg-wEBAAAAAfwBAQDyAgAh_QEBAAAABP4BAQAAAAT_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABC_sBAQAAAAH8AQEA8wIAIf0BAQAAAAT-AQEAAAAE_wEBAAAAAYACAQAAAAGBAgEAAAABggIBAAAAAYMCAQAAAAGEAgEAAAABhQIBAAAAAQ0EAAD5AgAg7wEAAPQCADDwAQAACwAQ8QEAAPQCADDyAQEA9QIAIfMBAQD1AgAh9AECAPYCACH1AUAA9wIAIfYBAgD2AgAh9wECAPYCACH4AQIA9gIAIfkBAgD2AgAh-gEgAPgCACEL-wEBAAAAAfwBAQDzAgAh_QEBAAAABP4BAQAAAAT_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABCPsBAgAAAAH8AQIA7AIAIf0BAgAAAAT-AQIAAAAE_wECAAAAAYACAgAAAAGBAgIAAAABggICAAAAAQj7AUAAAAAB_AFAAO8CACH9AUAAAAAE_gFAAAAABP8BQAAAAAGAAkAAAAABgQJAAAAAAYICQAAAAAEC-wEgAAAAAfwBIADtAgAhCwMAAK8DACAFAACwAwAg7wEAAK0DADDwAQAAUgAQ8QEAAK0DADCKAgEA9QIAIckCAgD2AgAhygICAPYCACHLAgAArgMAINsCAABSACDcAgAAUgAgBu8BAAD6AgAw8AEAAMsCABDxAQAA-gIAMIYCAQDnAgAhhwIBAOcCACGIAkAA6QIAIQbvAQAA-wIAMPABAAC4AgAQ8QEAAPsCADCGAgEA9QIAIYcCAQD1AgAhiAJAAPcCACEChgIBAAAAAYcCAQAAAAEK7wEAAP0CADDwAQAAsgIAEPEBAAD9AgAwigIBAOcCACGLAgQA_gIAIYwCAQDnAgAhjQIBAOcCACGOAgAA_wIAII8CQADpAgAhkAJAAIADACENBgAA7AIAICkAAPECACAqAACGAwAgKwAAhgMAICwAAIYDACD7AQQAAAAB_AEEAIUDACH9AQQAAAAE_gEEAAAABP8BBAAAAAGAAgQAAAABgQIEAAAAAYICBAAAAAEPBgAA7AIAICsAAIQDACAsAACEAwAg-wGAAAAAAfwBgAAAAAH_AYAAAAABgAKAAAAAAYECgAAAAAGCAoAAAAABkQIBAAAAAZICAQAAAAGTAgEAAAABlAKAAAAAAZUCgAAAAAGWAoAAAAABCwYAAIIDACArAACDAwAgLAAAgwMAIPsBQAAAAAH8AUAAgQMAIf0BQAAAAAX-AUAAAAAF_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQsGAACCAwAgKwAAgwMAICwAAIMDACD7AUAAAAAB_AFAAIEDACH9AUAAAAAF_gFAAAAABf8BQAAAAAGAAkAAAAABgQJAAAAAAYICQAAAAAEI-wECAAAAAfwBAgCCAwAh_QECAAAABf4BAgAAAAX_AQIAAAABgAICAAAAAYECAgAAAAGCAgIAAAABCPsBQAAAAAH8AUAAgwMAIf0BQAAAAAX-AUAAAAAF_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQz7AYAAAAAB_AGAAAAAAf8BgAAAAAGAAoAAAAABgQKAAAAAAYICgAAAAAGRAgEAAAABkgIBAAAAAZMCAQAAAAGUAoAAAAABlQKAAAAAAZYCgAAAAAENBgAA7AIAICkAAPECACAqAACGAwAgKwAAhgMAICwAAIYDACD7AQQAAAAB_AEEAIUDACH9AQQAAAAE_gEEAAAABP8BBAAAAAGAAgQAAAABgQIEAAAAAYICBAAAAAEI-wEEAAAAAfwBBACGAwAh_QEEAAAABP4BBAAAAAT_AQQAAAABgAIEAAAAAYECBAAAAAGCAgQAAAABCu8BAACHAwAw8AEAAJ8CABDxAQAAhwMAMIoCAQD1AgAhiwIEAIgDACGMAgEA9QIAIY0CAQD1AgAhjgIAAIkDACCPAkAA9wIAIZACQACKAwAhCPsBBAAAAAH8AQQAhgMAIf0BBAAAAAT-AQQAAAAE_wEEAAAAAYACBAAAAAGBAgQAAAABggIEAAAAAQz7AYAAAAAB_AGAAAAAAf8BgAAAAAGAAoAAAAABgQKAAAAAAYICgAAAAAGRAgEAAAABkgIBAAAAAZMCAQAAAAGUAoAAAAABlQKAAAAAAZYCgAAAAAEI-wFAAAAAAfwBQACDAwAh_QFAAAAABf4BQAAAAAX_AUAAAAABgAJAAAAAAYECQAAAAAGCAkAAAAABC-8BAACLAwAw8AEAAJkCABDxAQAAiwMAMPIBAQDnAgAhigIBAOcCACGPAkAA6QIAIZcCAQDnAgAhmAICAOgCACGZAgIA6AIAIZoCAQDnAgAhmwIBAIwDACEOBgAAggMAICsAAI4DACAsAACOAwAg-wEBAAAAAfwBAQCNAwAh_QEBAAAABf4BAQAAAAX_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABDgYAAIIDACArAACOAwAgLAAAjgMAIPsBAQAAAAH8AQEAjQMAIf0BAQAAAAX-AQEAAAAF_wEBAAAAAYACAQAAAAGBAgEAAAABggIBAAAAAYMCAQAAAAGEAgEAAAABhQIBAAAAAQv7AQEAAAAB_AEBAI4DACH9AQEAAAAF_gEBAAAABf8BAQAAAAGAAgEAAAABgQIBAAAAAYICAQAAAAGDAgEAAAABhAIBAAAAAYUCAQAAAAEK7wEAAI8DADDwAQAAgwIAEPEBAACPAwAw8gEBAOcCACHzAQAAkAOeAiKKAgEA5wIAIY8CQADpAgAhlwIBAOcCACGYAgIA6AIAIZwCAQDnAgAhBwYAAOwCACArAACSAwAgLAAAkgMAIPsBAAAAngIC_AEAAJEDngIi_QEAAACeAgj-AQAAAJ4CCAcGAADsAgAgKwAAkgMAICwAAJIDACD7AQAAAJ4CAvwBAACRA54CIv0BAAAAngII_gEAAACeAggE-wEAAACeAgL8AQAAkgOeAiL9AQAAAJ4CCP4BAAAAngIIDAgCAOgCACHvAQAAkwMAMPABAADtAQAQ8QEAAJMDADDyAQEA5wIAIY8CQADpAgAhlwIBAOcCACGYAgIA6AIAIZ4CAgDoAgAhoAIAAJQDoAIioQICAJUDACGiAkAAgAMAIQcGAADsAgAgKwAAmQMAICwAAJkDACD7AQAAAKACAvwBAACYA6ACIv0BAAAAoAII_gEAAACgAggNBgAAggMAICkAAJcDACAqAACCAwAgKwAAggMAICwAAIIDACD7AQIAAAAB_AECAJYDACH9AQIAAAAF_gECAAAABf8BAgAAAAGAAgIAAAABgQICAAAAAYICAgAAAAENBgAAggMAICkAAJcDACAqAACCAwAgKwAAggMAICwAAIIDACD7AQIAAAAB_AECAJYDACH9AQIAAAAF_gECAAAABf8BAgAAAAGAAgIAAAABgQICAAAAAYICAgAAAAEI-wEIAAAAAfwBCACXAwAh_QEIAAAABf4BCAAAAAX_AQgAAAABgAIIAAAAAYECCAAAAAGCAggAAAABBwYAAOwCACArAACZAwAgLAAAmQMAIPsBAAAAoAIC_AEAAJgDoAIi_QEAAACgAgj-AQAAAKACCAT7AQAAAKACAvwBAACZA6ACIv0BAAAAoAII_gEAAACgAggVCAIA6AIAIe8BAACaAwAw8AEAANcBABDxAQAAmgMAMPIBAQDnAgAhjwJAAOkCACGYAgIA6AIAIZ4CAgDoAgAhowICAOgCACGkAgEA5wIAIaUCAQDnAgAhpgIBAOcCACGnAgEAjAMAIakCAACbA6kCI6oCAgDoAgAhqwICAOgCACGsAgIA6AIAIa0CAgDoAgAhrgICAOgCACGvAgAA_wIAILACAQCMAwAhBwYAAIIDACArAACdAwAgLAAAnQMAIPsBAAAAqQID_AEAAJwDqQIj_QEAAACpAgn-AQAAAKkCCQcGAACCAwAgKwAAnQMAICwAAJ0DACD7AQAAAKkCA_wBAACcA6kCI_0BAAAAqQIJ_gEAAACpAgkE-wEAAACpAgP8AQAAnQOpAiP9AQAAAKkCCf4BAAAAqQIJBu8BAACeAwAw8AEAAL8BABDxAQAAngMAMIoCAQDnAgAhsQIBAOcCACGyAgEA5wIAIQoOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACEDswIAACIAILQCAAAiACC1AgAAIgAgDQgCAOgCACHvAQAAoQMAMPABAACnAQAQ8QEAAKEDADDyAQEA5wIAIZgCAgDoAgAhtgICAOgCACG4AgAAogO4AiK5AgIA6AIAIboCAgDoAgAhuwJAAIADACG8AkAAgAMAIb0CQACAAwAhBwYAAOwCACArAACkAwAgLAAApAMAIPsBAAAAuAIC_AEAAKMDuAIi_QEAAAC4Agj-AQAAALgCCAcGAADsAgAgKwAApAMAICwAAKQDACD7AQAAALgCAvwBAACjA7gCIv0BAAAAuAII_gEAAAC4AggE-wEAAAC4AgL8AQAApAO4AiL9AQAAALgCCP4BAAAAuAIIDe8BAAClAwAw8AEAAJEBABDxAQAApQMAMPIBAQDnAgAhmAICAOgCACG2AgIA6AIAIbkCAgDoAgAhugICAOgCACG9AkAAgAMAIb4CAQDnAgAhvwICAJUDACHAAgIA6AIAIcECAACmAwAgDwYAAIIDACArAACnAwAgLAAApwMAIPsBgAAAAAH8AYAAAAAB_wGAAAAAAYACgAAAAAGBAoAAAAABggKAAAAAAZECAQAAAAGSAgEAAAABkwIBAAAAAZQCgAAAAAGVAoAAAAABlgKAAAAAAQz7AYAAAAAB_AGAAAAAAf8BgAAAAAGAAoAAAAABgQKAAAAAAYICgAAAAAGRAgEAAAABkgIBAAAAAZMCAQAAAAGUAoAAAAABlQKAAAAAAZYCgAAAAAEM7wEAAKgDADDwAQAAewAQ8QEAAKgDADDyAQEA5wIAIZgCAgDoAgAhvQJAAIADACHCAgEA5wIAIcMCAQDnAgAhxAICAOgCACHGAgAAqQPGAiLHAkAA6QIAIcgCAQCMAwAhBwYAAOwCACArAACrAwAgLAAAqwMAIPsBAAAAxgIC_AEAAKoDxgIi_QEAAADGAgj-AQAAAMYCCAcGAADsAgAgKwAAqwMAICwAAKsDACD7AQAAAMYCAvwBAACqA8YCIv0BAAAAxgII_gEAAADGAggE-wEAAADGAgL8AQAAqwPGAiL9AQAAAMYCCP4BAAAAxgIIB-8BAACsAwAw8AEAAGUAEPEBAACsAwAwigIBAOcCACHJAgIA6AIAIcoCAgDoAgAhywIAAKYDACAJAwAArwMAIAUAALADACDvAQAArQMAMPABAABSABDxAQAArQMAMIoCAQD1AgAhyQICAPYCACHKAgIA9gIAIcsCAACuAwAgDPsBgAAAAAH8AYAAAAAB_wGAAAAAAYACgAAAAAGBAoAAAAABggKAAAAAAZECAQAAAAGSAgEAAAABkwIBAAAAAZQCgAAAAAGVAoAAAAABlgKAAAAAAQOzAgAABwAgtAIAAAcAILUCAAAHACAPBAAA-QIAIO8BAAD0AgAw8AEAAAsAEPEBAAD0AgAw8gEBAPUCACHzAQEA9QIAIfQBAgD2AgAh9QFAAPcCACH2AQIA9gIAIfcBAgD2AgAh-AECAPYCACH5AQIA9gIAIfoBIAD4AgAh2wIAAAsAINwCAAALACAP7wEAALEDADDwAQAATAAQ8QEAALEDADCKAgEA5wIAIY8CQADpAgAhsQIBAIwDACHMAgEA5wIAIc0CAQDnAgAhzgIBAIwDACHQAgAAsgPQAiLRAiAA6gIAIdICQACAAwAh0wJAAOkCACHUAiAA6gIAIdUCBAD-AgAhBwYAAOwCACArAAC0AwAgLAAAtAMAIPsBAAAA0AIC_AEAALMD0AIi_QEAAADQAgj-AQAAANACCAcGAADsAgAgKwAAtAMAICwAALQDACD7AQAAANACAvwBAACzA9ACIv0BAAAA0AII_gEAAADQAggE-wEAAADQAgL8AQAAtAPQAiL9AQAAANACCP4BAAAA0AIIEgoAALkDACALAAC6AwAgFgAAuAMAIO8BAAC1AwAw8AEAADkAEPEBAAC1AwAwigIBAPUCACGPAkAA9wIAIbECAQC2AwAhzAIBAPUCACHNAgEA9QIAIc4CAQC2AwAh0AIAALcD0AIi0QIgAPgCACHSAkAAigMAIdMCQAD3AgAh1AIgAPgCACHVAgQAiAMAIQv7AQEAAAAB_AEBAI4DACH9AQEAAAAF_gEBAAAABf8BAQAAAAGAAgEAAAABgQIBAAAAAYICAQAAAAGDAgEAAAABhAIBAAAAAYUCAQAAAAEE-wEAAADQAgL8AQAAtAPQAiL9AQAAANACCP4BAAAA0AIIA7MCAAADACC0AgAAAwAgtQIAAAMAIAOzAgAAEgAgtAIAABIAILUCAAASACADswIAABYAILQCAAAWACC1AgAAFgAgAvIBAQAAAAGjAgIAAAABGggCAPYCACENAAC-AwAgEQAAwAMAIBIAAL8DACATAAC_AwAgFAAAvwMAIO8BAAC8AwAw8AEAACIAEPEBAAC8AwAw8gEBAPUCACGPAkAA9wIAIZgCAgD2AgAhngICAPYCACGjAgIA9gIAIaQCAQD1AgAhpQIBAPUCACGmAgEA9QIAIacCAQC2AwAhqQIAAL0DqQIjqgICAPYCACGrAgIA9gIAIawCAgD2AgAhrQICAPYCACGuAgIA9gIAIa8CAACJAwAgsAIBALYDACEE-wEAAACpAgP8AQAAnQOpAiP9AQAAAKkCCf4BAAAAqQIJEggCAPYCACENAADEAwAgFQAAoAMAIBYAALgDACDvAQAAwgMAMPABAAAdABDxAQAAwgMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbgCAADDA7gCIrkCAgD2AgAhugICAPYCACG7AkAAigMAIbwCQACKAwAhvQJAAIoDACHbAgAAHQAg3AIAAB0AIAwOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACHbAgAALgAg3AIAAC4AIAwOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACHbAgAALgAg3AIAAC4AIAQIAgAAAAHyAQEAAAABmAICAAAAAbYCAgAAAAEQCAIA9gIAIQ0AAMQDACAVAACgAwAgFgAAuAMAIO8BAADCAwAw8AEAAB0AEPEBAADCAwAw8gEBAPUCACGYAgIA9gIAIbYCAgD2AgAhuAIAAMMDuAIiuQICAPYCACG6AgIA9gIAIbsCQACKAwAhvAJAAIoDACG9AkAAigMAIQT7AQAAALgCAvwBAACkA7gCIv0BAAAAuAII_gEAAAC4AggRBAAAxwMAIAwAAM0DACDvAQAAywMAMPABAAAOABDxAQAAywMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAg2wIAAA4AINwCAAAOACANBAAAxwMAIAkAAMYDACDvAQAAxQMAMPABAAAWABDxAQAAxQMAMPIBAQD1AgAhigIBAPUCACGPAkAA9wIAIZcCAQD1AgAhmAICAPYCACGZAgIA9gIAIZoCAQD1AgAhmwIBALYDACEUCgAAuQMAIAsAALoDACAWAAC4AwAg7wEAALUDADDwAQAAOQAQ8QEAALUDADCKAgEA9QIAIY8CQAD3AgAhsQIBALYDACHMAgEA9QIAIc0CAQD1AgAhzgIBALYDACHQAgAAtwPQAiLRAiAA-AIAIdICQACKAwAh0wJAAPcCACHUAiAA-AIAIdUCBACIAwAh2wIAADkAINwCAAA5ACASBwAA-QIAIAgAANEDACAKAAC5AwAgCwAAugMAIO8BAADPAwAw8AEAAAcAEPEBAADPAwAw8gEBAPUCACGYAgIA9gIAIb0CQACKAwAhwgIBAPUCACHDAgEA9QIAIcQCAgD2AgAhxgIAANADxgIixwJAAPcCACHIAgEAtgMAIdsCAAAHACDcAgAABwAgDAQAAMcDACAJAADGAwAg7wEAAMgDADDwAQAAEgAQ8QEAAMgDADDyAQEA9QIAIfMBAADJA54CIooCAQD1AgAhjwJAAPcCACGXAgEA9QIAIZgCAgD2AgAhnAIBAPUCACEE-wEAAACeAgL8AQAAkgOeAiL9AQAAAJ4CCP4BAAAAngIIA_IBAQAAAAGYAgIAAAABtgICAAAAAQ8EAADHAwAgDAAAzQMAIO8BAADLAwAw8AEAAA4AEPEBAADLAwAw8gEBAPUCACGYAgIA9gIAIbYCAgD2AgAhuQICAPYCACG6AgIA9gIAIb0CQACKAwAhvgIBAPUCACG_AgIAzAMAIcACAgD2AgAhwQIAAK4DACAI-wECAAAAAfwBAgCCAwAh_QECAAAABf4BAgAAAAX_AQIAAAABgAICAAAAAYECAgAAAAGCAgIAAAABA7MCAAAdACC0AgAAHQAgtQIAAB0AIALyAQEAAAABmAICAAAAARAHAAD5AgAgCAAA0QMAIAoAALkDACALAAC6AwAg7wEAAM8DADDwAQAABwAQ8QEAAM8DADDyAQEA9QIAIZgCAgD2AgAhvQJAAIoDACHCAgEA9QIAIcMCAQD1AgAhxAICAPYCACHGAgAA0APGAiLHAkAA9wIAIcgCAQC2AwAhBPsBAAAAxgIC_AEAAKsDxgIi_QEAAADGAgj-AQAAAMYCCAOzAgAADgAgtAIAAA4AILUCAAAOACAFCAIAAAAB8gEBAAAAAZcCAQAAAAGYAgIAAAABngICAAAAAQ4IAgD2AgAhCQAAxgMAIA0AAL4DACDvAQAA0wMAMPABAAADABDxAQAA0wMAMPIBAQD1AgAhjwJAAPcCACGXAgEA9QIAIZgCAgD2AgAhngICAPYCACGgAgAA1AOgAiKhAgIAzAMAIaICQACKAwAhBPsBAAAAoAIC_AEAAJkDoAIi_QEAAACgAgj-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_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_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-AQAMN8CAAD5BAAg4AIAAPoEADDhAgAA-gQAMOICAAD6BAAw4wIAAPoEADDkAgAA_AQAMOUCAAD9BAAwCRUAAO0EACAWAADuBAAgtgICAAAAAbgCAAAAuAICuQICAAAAAboCAgAAAAG7AkAAAAABvAJAAAAAAb0CQAAAAAECAAAAHwAgIwAAgQUAIAMAAAAfACAjAACBBQAgJAAAgAUAIAEcAACRBgAwEQgCAPYCACENAADEAwAgFQAAoAMAIBYAALgDACDvAQAAwgMAMPABAAAdABDxAQAAwgMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbgCAADDA7gCIrkCAgD2AgAhugICAPYCACG7AkAAigMAIbwCQACKAwAhvQJAAIoDACHXAgAAwQMAIAIAAAAfACAcAACABQAgAgAAAP4EACAcAAD_BAAgDQgCAPYCACHvAQAA_QQAMPABAAD-BAAQ8QEAAP0EADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG4AgAAwwO4AiK5AgIA9gIAIboCAgD2AgAhuwJAAIoDACG8AkAAigMAIb0CQACKAwAhDQgCAPYCACHvAQAA_QQAMPABAAD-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_AMAIPMBAAD7A54CIooCAQDaAwAhjwJAANwDACGXAgEA2gMAIZwCAQDaAwAhBgkAAP4DACDzAQAAAJ4CAooCAQAAAAGPAkAAAAABlwIBAAAAAZwCAQAAAAEJDAAAgwUAILYCAgAAAAG5AgIAAAABugICAAAAAb0CQAAAAAG-AgEAAAABvwICAAAAAcACAgAAAAHBAoAAAAABAgAAABAAICMAALEFACADAAAAEAAgIwAAsQUAICQAALAFACABHAAAiQYAMBAEAADHAwAgDAAAzQMAIO8BAADLAwAw8AEAAA4AEPEBAADLAwAw8gEBAPUCACGYAgIA9gIAIbYCAgD2AgAhuQICAPYCACG6AgIA9gIAIb0CQACKAwAhvgIBAPUCACG_AgIAzAMAIcACAgD2AgAhwQIAAK4DACDYAgAAygMAIAIAAAAQACAcAACwBQAgAgAAAK4FACAcAACvBQAgDe8BAACtBQAw8AEAAK4FABDxAQAArQUAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAgDe8BAACtBQAw8AEAAK4FABDxAQAArQUAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAgCLYCAgDbAwAhuQICANsDACG6AgIA2wMAIb0CQADrAwAhvgIBANoDACG_AgIAhgQAIcACAgDbAwAhwQKAAAAAAQkMAAD1BAAgtgICANsDACG5AgIA2wMAIboCAgDbAwAhvQJAAOsDACG-AgEA2gMAIb8CAgCGBAAhwAICANsDACHBAoAAAAABCQwAAIMFACC2AgIAAAABuQICAAAAAboCAgAAAAG9AkAAAAABvgIBAAAAAb8CAgAAAAHAAgIAAAABwQKAAAAAAQMjAACHBgAg3QIAAIgGACDjAgAATwAgBCMAAKYFADDdAgAApwUAMN8CAACpBQAg4wIAAKoFADAEIwAAmgUAMN0CAACbBQAw3wIAAJ0FACDjAgAAngUAMAQjAACOBQAw3QIAAI8FADDfAgAAkQUAIOMCAACSBQAwAAAAAAALIwAAwgUAMCQAAMcFADDdAgAAwwUAMN4CAADEBQAw3wIAAMUFACDgAgAAxgUAMOECAADGBQAw4gIAAMYFADDjAgAAxgUAMOQCAADIBQAw5QIAAMkFADAHIwAAvQUAICQAAMAFACDdAgAAvgUAIN4CAAC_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_QMAIPIBAQDaAwAh8wEAAPsDngIiigIBANoDACGPAkAA3AMAIZgCAgDbAwAhnAIBANoDACEHBAAA_wMAIPIBAQAAAAHzAQAAAJ4CAooCAQAAAAGPAkAAAAABmAICAAAAAZwCAQAAAAEJCAIAAAABDQAAiQQAIPIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGgAgAAAKACAqECAgAAAAGiAkAAAAABAgAAAAUAICMAAPUFACADAAAABQAgIwAA9QUAICQAAPQFACABHAAAgwYAMAIAAAAFACAcAAD0BQAgAgAAAN8EACAcAADzBQAgCAgCANsDACHyAQEA2gMAIY8CQADcAwAhmAICANsDACGeAgIA2wMAIaACAACFBKACIqECAgCGBAAhogJAAOsDACEJCAIA2wMAIQ0AAIcEACDyAQEA2gMAIY8CQADcAwAhmAICANsDACGeAgIA2wMAIaACAACFBKACIqECAgCGBAAhogJAAOsDACEJCAIAAAABDQAAiQQAIPIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGgAgAAAKACAqECAgAAAAGiAkAAAAABBCMAAO0FADDdAgAA7gUAMN8CAADwBQAg4wIAANsEADAEIwAA5AUAMN0CAADlBQAw3wIAAOcFACDjAgAAngUAMAQjAADbBQAw3QIAANwFADDfAgAA3gUAIOMCAACSBQAwAAAABg0AAP4FACAVAADNBAAgFgAA-QUAILsCAADkAwAgvAIAAOQDACC9AgAA5AMAIAQOAADNBAAgDwAAzQQAIBAAAM0EACARAADNBAAgBQQAAIAGACAMAACBBgAgvQIAAOQDACC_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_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_b6sBDnCsAQ5xrgEOcq8BDnOwAQ50sgEOdbQBEna1AUB3twEOeLkBEnm6AUF6uwEOe7wBDny9ARJ9wAFCfsEBRn_CAQ2AAcMBDYEBxAENggHFAQ2DAcYBDYQByAENhQHKARKGAcsBR4cBzgENiAHQARKJAdEBSIoB0wENiwHUAQ2MAdUBEo0B2AFJjgHZAU-PAdoBApAB2wECkQHcAQKSAd0BApMB3gEClAHgAQKVAeIBEpYB4wFQlwHlAQKYAecBEpkB6AFRmgHpAQKbAeoBApwB6wESnQHuAVKeAe8BWJ8B8AEJoAHxAQmhAfIBCaIB8wEJowH0AQmkAfYBCaUB-AESpgH5AVmnAfsBCagB_QESqQH-AVqqAf8BCasBgAIJrAGBAhKtAYQCW64BhQJhrwGGAgqwAYcCCrEBiAIKsgGJAgqzAYoCCrQBjAIKtQGOAhK2AY8CYrcBkQIKuAGTAhK5AZQCY7oBlQIKuwGWAgq8AZcCEr0BmgJkvgGbAmq_AZ0Ca8ABngJrwQGhAmvCAaICa8MBowJrxAGlAmvFAacCEsYBqAJsxwGqAmvIAawCEskBrQJtygGuAmvLAa8Ca8wBsAISzQGzAm7OAbQCdM8BtgJ10AG3AnXRAboCddIBuwJ10wG8AnXUAb4CddUBwAIS1gHBAnbXAcMCddgBxQIS2QHGAnfaAccCddsByAJ13AHJAhLdAcwCeN4BzQJ83wHPAgfgAdACB-EB0gIH4gHTAgfjAdQCB-QB1gIH5QHYAhLmAdkCfecB2wIH6AHdAhLpAd4CfuoB3wIH6wHgAgfsAeECEu0B5AJ_7gHlAoUB"
};
async function decodeBase64AsWasm(wasmBase64) {
    const { Buffer } = await Promise.resolve(/*! import() */).then(__webpack_require__.t.bind(__webpack_require__, /*! node:buffer */ "node:buffer", 23));
    const wasmArray = Buffer.from(wasmBase64, 'base64');
    return new WebAssembly.Module(wasmArray);
}
config.compilerWasm = {
    getRuntime: async () => await Promise.resolve(/*! import() */).then(__webpack_require__.t.bind(__webpack_require__, /*! @prisma/client/runtime/query_compiler_fast_bg.postgresql.js */ "@prisma/client/runtime/query_compiler_fast_bg.postgresql.js", 23)),
    getQueryCompilerWasmModule: async () => {
        const { wasm } = await Promise.resolve(/*! import() */).then(__webpack_require__.t.bind(__webpack_require__, /*! @prisma/client/runtime/query_compiler_fast_bg.postgresql.wasm-base64.js */ "@prisma/client/runtime/query_compiler_fast_bg.postgresql.wasm-base64.js", 23));
        return await decodeBase64AsWasm(wasm);
    },
    importName: "./query_compiler_fast_bg.js"
};
function getPrismaClientClass() {
    return runtime.getPrismaClient(config);
}


/***/ },

/***/ "./libs/database/src/generated/prisma/internal/prismaNamespace.ts"
/*!************************************************************************!*\
  !*** ./libs/database/src/generated/prisma/internal/prismaNamespace.ts ***!
  \************************************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.defineExtension = exports.JsonNullValueFilter = exports.NullsOrder = exports.QueryMode = exports.JsonNullValueInput = exports.NullableJsonNullValueInput = exports.SortOrder = exports.SimulationScalarFieldEnum = exports.ProcessedEventScalarFieldEnum = exports.OutboxEventScalarFieldEnum = exports.MatchQuestionScalarFieldEnum = exports.ChatMessageScalarFieldEnum = exports.PredictionScalarFieldEnum = exports.BallScalarFieldEnum = exports.PlayerScalarFieldEnum = exports.OverScalarFieldEnum = exports.InningsScalarFieldEnum = exports.MatchCycleScalarFieldEnum = exports.MatchScalarFieldEnum = exports.UserScalarFieldEnum = exports.TransactionIsolationLevel = exports.ModelName = exports.AnyNull = exports.JsonNull = exports.DbNull = exports.NullTypes = exports.prismaVersion = exports.getExtensionContext = exports.Decimal = exports.Sql = exports.raw = exports.join = exports.empty = exports.sql = exports.PrismaClientValidationError = exports.PrismaClientInitializationError = exports.PrismaClientRustPanicError = exports.PrismaClientUnknownRequestError = exports.PrismaClientKnownRequestError = void 0;
const runtime = __importStar(__webpack_require__(/*! @prisma/client/runtime/client */ "@prisma/client/runtime/client"));
exports.PrismaClientKnownRequestError = runtime.PrismaClientKnownRequestError;
exports.PrismaClientUnknownRequestError = runtime.PrismaClientUnknownRequestError;
exports.PrismaClientRustPanicError = runtime.PrismaClientRustPanicError;
exports.PrismaClientInitializationError = runtime.PrismaClientInitializationError;
exports.PrismaClientValidationError = runtime.PrismaClientValidationError;
exports.sql = runtime.sqltag;
exports.empty = runtime.empty;
exports.join = runtime.join;
exports.raw = runtime.raw;
exports.Sql = runtime.Sql;
exports.Decimal = runtime.Decimal;
exports.getExtensionContext = runtime.Extensions.getExtensionContext;
exports.prismaVersion = {
    client: "7.10.1",
    engine: "d1b3f377ca835d73fd50954a5e22128b9ebdd6b8"
};
exports.NullTypes = {
    DbNull: runtime.NullTypes.DbNull,
    JsonNull: runtime.NullTypes.JsonNull,
    AnyNull: runtime.NullTypes.AnyNull,
};
exports.DbNull = runtime.DbNull;
exports.JsonNull = runtime.JsonNull;
exports.AnyNull = runtime.AnyNull;
exports.ModelName = {
    User: 'User',
    Match: 'Match',
    MatchCycle: 'MatchCycle',
    Innings: 'Innings',
    Over: 'Over',
    Player: 'Player',
    Ball: 'Ball',
    Prediction: 'Prediction',
    ChatMessage: 'ChatMessage',
    MatchQuestion: 'MatchQuestion',
    OutboxEvent: 'OutboxEvent',
    ProcessedEvent: 'ProcessedEvent',
    Simulation: 'Simulation'
};
exports.TransactionIsolationLevel = runtime.makeStrictEnum({
    ReadUncommitted: 'ReadUncommitted',
    ReadCommitted: 'ReadCommitted',
    RepeatableRead: 'RepeatableRead',
    Serializable: 'Serializable'
});
exports.UserScalarFieldEnum = {
    id: 'id',
    clerkId: 'clerkId',
    email: 'email',
    name: 'name',
    imageUrl: 'imageUrl',
    role: 'role',
    disabled: 'disabled',
    deletedAt: 'deletedAt',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    clerkBlocked: 'clerkBlocked',
    clerkVersion: 'clerkVersion'
};
exports.MatchScalarFieldEnum = {
    id: 'id',
    lastSeq: 'lastSeq',
    currentCycle: 'currentCycle',
    snapshot: 'snapshot'
};
exports.MatchCycleScalarFieldEnum = {
    matchId: 'matchId',
    cycle: 'cycle',
    teamA: 'teamA',
    teamB: 'teamB',
    oversLimit: 'oversLimit',
    phase: 'phase',
    startedAt: 'startedAt',
    endedAt: 'endedAt',
    result: 'result'
};
exports.InningsScalarFieldEnum = {
    matchId: 'matchId',
    cycle: 'cycle',
    number: 'number',
    battingTeam: 'battingTeam',
    target: 'target',
    runs: 'runs',
    wickets: 'wickets',
    legalBalls: 'legalBalls',
    summary: 'summary',
    endedAt: 'endedAt'
};
exports.OverScalarFieldEnum = {
    matchId: 'matchId',
    cycle: 'cycle',
    innings: 'innings',
    number: 'number',
    state: 'state',
    runs: 'runs',
    legalBalls: 'legalBalls',
    predictionClosesAt: 'predictionClosesAt',
    lockedAt: 'lockedAt',
    endedAt: 'endedAt'
};
exports.PlayerScalarFieldEnum = {
    id: 'id',
    name: 'name',
    team: 'team'
};
exports.BallScalarFieldEnum = {
    matchId: 'matchId',
    seq: 'seq',
    cycle: 'cycle',
    innings: 'innings',
    over: 'over',
    strikerId: 'strikerId',
    bowlerId: 'bowlerId',
    partnerId: 'partnerId',
    dismissedId: 'dismissedId',
    dismissal: 'dismissal',
    batRuns: 'batRuns',
    wides: 'wides',
    noBalls: 'noBalls',
    byes: 'byes',
    legByes: 'legByes',
    scoreAfter: 'scoreAfter',
    commentary: 'commentary',
    createdAt: 'createdAt'
};
exports.PredictionScalarFieldEnum = {
    matchId: 'matchId',
    cycle: 'cycle',
    innings: 'innings',
    over: 'over',
    userId: 'userId',
    bucket: 'bucket',
    points: 'points',
    scoredAt: 'scoredAt',
    createdAt: 'createdAt'
};
exports.ChatMessageScalarFieldEnum = {
    id: 'id',
    userId: 'userId',
    matchId: 'matchId',
    cycle: 'cycle',
    text: 'text',
    status: 'status',
    createdAt: 'createdAt'
};
exports.MatchQuestionScalarFieldEnum = {
    id: 'id',
    userId: 'userId',
    matchId: 'matchId',
    cycle: 'cycle',
    asOfSeq: 'asOfSeq',
    question: 'question',
    answer: 'answer',
    createdAt: 'createdAt'
};
exports.OutboxEventScalarFieldEnum = {
    id: 'id',
    position: 'position',
    topic: 'topic',
    key: 'key',
    payload: 'payload',
    createdAt: 'createdAt',
    publishedAt: 'publishedAt'
};
exports.ProcessedEventScalarFieldEnum = {
    groupId: 'groupId',
    eventId: 'eventId',
    processedAt: 'processedAt'
};
exports.SimulationScalarFieldEnum = {
    matchId: 'matchId',
    status: 'status',
    revision: 'revision',
    nextAt: 'nextAt',
    ballMs: 'ballMs',
    windowMs: 'windowMs',
    inningsMs: 'inningsMs',
    breakMs: 'breakMs',
    repeat: 'repeat'
};
exports.SortOrder = {
    asc: 'asc',
    desc: 'desc'
};
exports.NullableJsonNullValueInput = {
    DbNull: exports.DbNull,
    JsonNull: exports.JsonNull
};
exports.JsonNullValueInput = {
    JsonNull: exports.JsonNull
};
exports.QueryMode = {
    default: 'default',
    insensitive: 'insensitive'
};
exports.NullsOrder = {
    first: 'first',
    last: 'last'
};
exports.JsonNullValueFilter = {
    DbNull: exports.DbNull,
    JsonNull: exports.JsonNull,
    AnyNull: exports.AnyNull
};
exports.defineExtension = runtime.Extensions.defineExtension;


/***/ },

/***/ "./libs/database/src/index.ts"
/*!************************************!*\
  !*** ./libs/database/src/index.ts ***!
  \************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
__exportStar(__webpack_require__(/*! ./database.module */ "./libs/database/src/database.module.ts"), exports);
__exportStar(__webpack_require__(/*! ./database.service */ "./libs/database/src/database.service.ts"), exports);


/***/ },

/***/ "./libs/kafka/src/index.ts"
/*!*********************************!*\
  !*** ./libs/kafka/src/index.ts ***!
  \*********************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
__exportStar(__webpack_require__(/*! ./kafka.module */ "./libs/kafka/src/kafka.module.ts"), exports);
__exportStar(__webpack_require__(/*! ./kafka.service */ "./libs/kafka/src/kafka.service.ts"), exports);
__exportStar(__webpack_require__(/*! ./outbox */ "./libs/kafka/src/outbox.ts"), exports);


/***/ },

/***/ "./libs/kafka/src/kafka.module.ts"
/*!****************************************!*\
  !*** ./libs/kafka/src/kafka.module.ts ***!
  \****************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.KafkaModule = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const kafka_service_1 = __webpack_require__(/*! ./kafka.service */ "./libs/kafka/src/kafka.service.ts");
let KafkaModule = class KafkaModule {
};
exports.KafkaModule = KafkaModule;
exports.KafkaModule = KafkaModule = __decorate([
    (0, common_1.Module)({
        imports: [config_1.ConfigModule],
        providers: [kafka_service_1.KafkaService],
        exports: [kafka_service_1.KafkaService],
    })
], KafkaModule);


/***/ },

/***/ "./libs/kafka/src/kafka.service.ts"
/*!*****************************************!*\
  !*** ./libs/kafka/src/kafka.service.ts ***!
  \*****************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var _a;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.KafkaService = exports.envelope = exports.topics = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const kafkajs_1 = __webpack_require__(/*! kafkajs */ "kafkajs");
const zod_1 = __webpack_require__(/*! zod */ "zod");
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
    __metadata("design:paramtypes", [typeof (_a = typeof config_1.ConfigService !== "undefined" && config_1.ConfigService) === "function" ? _a : Object])
], KafkaService);


/***/ },

/***/ "./libs/kafka/src/outbox.ts"
/*!**********************************!*\
  !*** ./libs/kafka/src/outbox.ts ***!
  \**********************************/
(__unused_webpack_module, exports, __webpack_require__) {


Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.relayBatch = relayBatch;
const kafka_service_1 = __webpack_require__(/*! ./kafka.service */ "./libs/kafka/src/kafka.service.ts");
async function relayBatch(kafka, read, markPublished) {
    const rows = await read();
    for (const row of rows) {
        await kafka.publish(kafka_service_1.envelope.parse({ ...row, createdAt: row.createdAt.toISOString() }));
        await markPublished(row.id);
    }
    return rows.length;
}


/***/ },

/***/ "./libs/redis/src/index.ts"
/*!*********************************!*\
  !*** ./libs/redis/src/index.ts ***!
  \*********************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
__exportStar(__webpack_require__(/*! ./redis.module */ "./libs/redis/src/redis.module.ts"), exports);
__exportStar(__webpack_require__(/*! ./redis.service */ "./libs/redis/src/redis.service.ts"), exports);
__exportStar(__webpack_require__(/*! ./redis-pubsub.service */ "./libs/redis/src/redis-pubsub.service.ts"), exports);


/***/ },

/***/ "./libs/redis/src/redis-pubsub.service.ts"
/*!************************************************!*\
  !*** ./libs/redis/src/redis-pubsub.service.ts ***!
  \************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var RedisPubSubService_1;
var _a;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.RedisPubSubService = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const redis_service_1 = __webpack_require__(/*! ./redis.service */ "./libs/redis/src/redis.service.ts");
let RedisPubSubService = RedisPubSubService_1 = class RedisPubSubService {
    redisService;
    logger = new common_1.Logger(RedisPubSubService_1.name);
    publisher;
    subscriber;
    handlers = new Map();
    constructor(redisService) {
        this.redisService = redisService;
        this.publisher = this.redisService.getClient().duplicate({
            lazyConnect: true,
        });
        this.subscriber = this.redisService.getClient().duplicate({
            lazyConnect: true,
            autoResubscribe: true,
        });
        this.publisher.on('error', (error) => {
            this.logger.error(`Publisher error: ${error.message}`);
        });
        this.subscriber.on('error', (error) => {
            this.logger.error(`Subscriber error: ${error.message}`);
        });
        this.subscriber.on('message', (channel, message) => {
            try {
                const data = JSON.parse(message);
                const handlers = this.handlers.get(channel);
                handlers?.forEach((handler) => {
                    try {
                        handler(data);
                    }
                    catch {
                        this.logger.error(`Handler failed for ${channel}`);
                    }
                });
            }
            catch {
                this.logger.error(`Invalid JSON received on ${channel}`);
            }
        });
    }
    async publish(channel, data) {
        return this.publisher.publish(channel, JSON.stringify(data));
    }
    async subscribe(channel, handler) {
        let handlers = this.handlers.get(channel);
        if (!handlers) {
            handlers = new Set();
            this.handlers.set(channel, handlers);
        }
        handlers.add(handler);
        try {
            await this.subscriber.subscribe(channel);
            this.logger.log(`Subscribed to ${channel}`);
        }
        catch (error) {
            handlers.delete(handler);
            if (handlers.size === 0) {
                this.handlers.delete(channel);
            }
            throw error;
        }
    }
    async unsubscribe(channel, handler) {
        const handlers = this.handlers.get(channel);
        if (handler && handlers) {
            handlers.delete(handler);
            if (handlers.size > 0) {
                return;
            }
        }
        await this.subscriber.unsubscribe(channel);
        this.handlers.delete(channel);
    }
    async onModuleDestroy() {
        this.handlers.clear();
        await Promise.all([this.publisher, this.subscriber].map(async (client) => {
            if (client.status === 'ready') {
                await client.quit().catch(() => client.disconnect());
            }
            else {
                client.disconnect();
            }
        }));
        this.logger.log('Redis Pub/Sub disconnected');
    }
};
exports.RedisPubSubService = RedisPubSubService;
exports.RedisPubSubService = RedisPubSubService = RedisPubSubService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof redis_service_1.RedisService !== "undefined" && redis_service_1.RedisService) === "function" ? _a : Object])
], RedisPubSubService);


/***/ },

/***/ "./libs/redis/src/redis.module.ts"
/*!****************************************!*\
  !*** ./libs/redis/src/redis.module.ts ***!
  \****************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.RedisModule = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const redis_service_1 = __webpack_require__(/*! ./redis.service */ "./libs/redis/src/redis.service.ts");
const redis_pubsub_service_1 = __webpack_require__(/*! ./redis-pubsub.service */ "./libs/redis/src/redis-pubsub.service.ts");
let RedisModule = class RedisModule {
};
exports.RedisModule = RedisModule;
exports.RedisModule = RedisModule = __decorate([
    (0, common_1.Module)({
        imports: [config_1.ConfigModule],
        providers: [redis_service_1.RedisService, redis_pubsub_service_1.RedisPubSubService],
        exports: [redis_service_1.RedisService, redis_pubsub_service_1.RedisPubSubService],
    })
], RedisModule);


/***/ },

/***/ "./libs/redis/src/redis.service.ts"
/*!*****************************************!*\
  !*** ./libs/redis/src/redis.service.ts ***!
  \*****************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var RedisService_1;
var _a;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.RedisService = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const ioredis_1 = __importDefault(__webpack_require__(/*! ioredis */ "ioredis"));
let RedisService = RedisService_1 = class RedisService {
    configService;
    logger = new common_1.Logger(RedisService_1.name);
    client;
    defaultTTL;
    constructor(configService) {
        this.configService = configService;
        this.defaultTTL = Number(this.configService.get('REDIS_DEFAULT_TTL') ?? 3600);
        if (!Number.isSafeInteger(this.defaultTTL) || this.defaultTTL < 0) {
            throw new Error('Invalid REDIS_DEFAULT_TTL');
        }
        this.client = new ioredis_1.default(this.configService.getOrThrow('REDIS_URL'), {
            lazyConnect: true,
            maxRetriesPerRequest: 3,
            connectTimeout: 10000,
            enableReadyCheck: true,
            retryStrategy(times) {
                return Math.min(times * 200, 5000);
            },
        });
        this.client.on('ready', () => {
            this.logger.log('Redis connected successfully');
        });
        this.client.on('error', (error) => {
            this.logger.error(error.message);
        });
        this.client.on('reconnecting', () => {
            this.logger.warn('Redis reconnecting...');
        });
        this.client.on('close', () => {
            this.logger.warn('Redis connection closed');
        });
    }
    async onModuleInit() {
        await this.client.connect();
        await this.client.ping();
    }
    getClient() {
        return this.client;
    }
    async set(key, value, ttl = this.defaultTTL) {
        if (!Number.isSafeInteger(ttl) || ttl < 0) {
            throw new Error('Invalid Redis TTL');
        }
        const data = JSON.stringify(value);
        if (data === undefined) {
            throw new Error('Value cannot be serialized');
        }
        if (ttl > 0) {
            await this.client.set(key, data, 'EX', ttl);
        }
        else {
            await this.client.set(key, data);
        }
    }
    async get(key) {
        const data = await this.client.get(key);
        if (data === null) {
            return null;
        }
        return JSON.parse(data);
    }
    async delete(key) {
        return this.client.del(key);
    }
    async exists(key) {
        return (await this.client.exists(key)) === 1;
    }
    async expire(key, seconds) {
        return (await this.client.expire(key, seconds)) === 1;
    }
    async ttl(key) {
        return this.client.ttl(key);
    }
    async increment(key) {
        return this.client.incr(key);
    }
    async decrement(key) {
        return this.client.decr(key);
    }
    async ping() {
        return this.client.ping();
    }
    async updateScore(key, member, score) {
        await this.client.zadd(key, score, member);
    }
    async getLeaderboard(key, limit = 10) {
        if (!Number.isSafeInteger(limit) || limit < 1) {
            throw new Error('Invalid leaderboard limit');
        }
        const data = await this.client.zrevrange(key, 0, limit - 1, 'WITHSCORES');
        const leaderboard = [];
        for (let i = 0; i < data.length; i += 2) {
            leaderboard.push({
                userId: data[i],
                score: Number(data[i + 1]),
            });
        }
        return leaderboard;
    }
    async onModuleDestroy() {
        if (this.client.status === 'ready') {
            await this.client.quit().catch(() => this.client.disconnect());
        }
        else {
            this.client.disconnect();
        }
        this.logger.log('Redis disconnected');
    }
};
exports.RedisService = RedisService;
exports.RedisService = RedisService = RedisService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof config_1.ConfigService !== "undefined" && config_1.ConfigService) === "function" ? _a : Object])
], RedisService);


/***/ },

/***/ "@nestjs/common"
/*!*********************************!*\
  !*** external "@nestjs/common" ***!
  \*********************************/
(module) {

module.exports = require("@nestjs/common");

/***/ },

/***/ "@nestjs/config"
/*!*********************************!*\
  !*** external "@nestjs/config" ***!
  \*********************************/
(module) {

module.exports = require("@nestjs/config");

/***/ },

/***/ "@nestjs/core"
/*!*******************************!*\
  !*** external "@nestjs/core" ***!
  \*******************************/
(module) {

module.exports = require("@nestjs/core");

/***/ },

/***/ "@prisma/adapter-pg"
/*!*************************************!*\
  !*** external "@prisma/adapter-pg" ***!
  \*************************************/
(module) {

module.exports = require("@prisma/adapter-pg");

/***/ },

/***/ "@prisma/client/runtime/client"
/*!************************************************!*\
  !*** external "@prisma/client/runtime/client" ***!
  \************************************************/
(module) {

module.exports = require("@prisma/client/runtime/client");

/***/ },

/***/ "@prisma/client/runtime/query_compiler_fast_bg.postgresql.js"
/*!******************************************************************************!*\
  !*** external "@prisma/client/runtime/query_compiler_fast_bg.postgresql.js" ***!
  \******************************************************************************/
(module) {

module.exports = require("@prisma/client/runtime/query_compiler_fast_bg.postgresql.js");

/***/ },

/***/ "@prisma/client/runtime/query_compiler_fast_bg.postgresql.wasm-base64.js"
/*!******************************************************************************************!*\
  !*** external "@prisma/client/runtime/query_compiler_fast_bg.postgresql.wasm-base64.js" ***!
  \******************************************************************************************/
(module) {

module.exports = require("@prisma/client/runtime/query_compiler_fast_bg.postgresql.wasm-base64.js");

/***/ },

/***/ "ioredis"
/*!**************************!*\
  !*** external "ioredis" ***!
  \**************************/
(module) {

module.exports = require("ioredis");

/***/ },

/***/ "kafkajs"
/*!**************************!*\
  !*** external "kafkajs" ***!
  \**************************/
(module) {

module.exports = require("kafkajs");

/***/ },

/***/ "zod"
/*!**********************!*\
  !*** external "zod" ***!
  \**********************/
(module) {

module.exports = require("zod");

/***/ },

/***/ "node:buffer"
/*!******************************!*\
  !*** external "node:buffer" ***!
  \******************************/
(module) {

module.exports = require("node:buffer");

/***/ },

/***/ "node:crypto"
/*!******************************!*\
  !*** external "node:crypto" ***!
  \******************************/
(module) {

module.exports = require("node:crypto");

/***/ }

/******/ 	});
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		if (!(moduleId in __webpack_modules__)) {
/******/ 			delete __webpack_module_cache__[moduleId];
/******/ 			var e = new Error("Cannot find module '" + moduleId + "'");
/******/ 			e.code = 'MODULE_NOT_FOUND';
/******/ 			throw e;
/******/ 		}
/******/ 		__webpack_modules__[moduleId].call(module.exports, module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/create fake namespace object */
/******/ 	(() => {
/******/ 		var getProto = Object.getPrototypeOf ? (obj) => (Object.getPrototypeOf(obj)) : (obj) => (obj.__proto__);
/******/ 		var leafPrototypes;
/******/ 		// create a fake namespace object
/******/ 		// mode & 1: value is a module id, require it
/******/ 		// mode & 2: merge all properties of value into the ns
/******/ 		// mode & 4: return value when already ns object
/******/ 		// mode & 16: return value when it's Promise-like
/******/ 		// mode & 8|1: behave like require
/******/ 		__webpack_require__.t = function(value, mode) {
/******/ 			if(mode & 1) value = this(value);
/******/ 			if(mode & 8) return value;
/******/ 			if(typeof value === 'object' && value) {
/******/ 				if((mode & 4) && value.__esModule) return value;
/******/ 				if((mode & 16) && typeof value.then === 'function') return value;
/******/ 			}
/******/ 			var ns = Object.create(null);
/******/ 			__webpack_require__.r(ns);
/******/ 			var def = {};
/******/ 			leafPrototypes = leafPrototypes || [null, getProto({}), getProto([]), getProto(getProto)];
/******/ 			for(var current = mode & 2 && value; (typeof current == 'object' || typeof current == 'function') && !~leafPrototypes.indexOf(current); current = getProto(current)) {
/******/ 				Object.getOwnPropertyNames(current).forEach((key) => (def[key] = () => (value[key])));
/******/ 			}
/******/ 			def['default'] = () => (value);
/******/ 			__webpack_require__.d(ns, def);
/******/ 			return ns;
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/define property getters */
/******/ 	(() => {
/******/ 		// define getter functions for harmony exports
/******/ 		__webpack_require__.d = (exports, definition) => {
/******/ 			for(var key in definition) {
/******/ 				if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 					Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 				}
/******/ 			}
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	(() => {
/******/ 		__webpack_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop))
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/make namespace object */
/******/ 	(() => {
/******/ 		// define __esModule on exports
/******/ 		__webpack_require__.r = (exports) => {
/******/ 			if(typeof Symbol !== 'undefined' && Symbol.toStringTag) {
/******/ 				Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
/******/ 			}
/******/ 			Object.defineProperty(exports, '__esModule', { value: true });
/******/ 		};
/******/ 	})();
/******/ 	
/************************************************************************/
var __webpack_exports__ = {};
// This entry needs to be wrapped in an IIFE because it needs to be isolated against other modules in the chunk.
(() => {
var exports = __webpack_exports__;
/*!****************************************!*\
  !*** ./apps/match-service/src/main.ts ***!
  \****************************************/

Object.defineProperty(exports, "__esModule", ({ value: true }));
const core_1 = __webpack_require__(/*! @nestjs/core */ "@nestjs/core");
const match_service_module_1 = __webpack_require__(/*! ./match-service.module */ "./apps/match-service/src/match-service.module.ts");
async function bootstrap() {
    const app = await core_1.NestFactory.create(match_service_module_1.MatchServiceModule);
    app.enableShutdownHooks();
    const port = Number(process.env.MATCH_SERVICE_PORT ?? 4002);
    await app.listen(port, '127.0.0.1');
    console.log(`Match Service running on port ${port}`);
}
bootstrap();

})();

/******/ })()
;
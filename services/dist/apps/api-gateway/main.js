/******/ (() => { // webpackBootstrap
/******/ 	"use strict";
/******/ 	var __webpack_modules__ = ({

/***/ "./apps/api-gateway/src/account.guard.ts"
/*!***********************************************!*\
  !*** ./apps/api-gateway/src/account.guard.ts ***!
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
var _a, _b, _c;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.AccountGuard = exports.Roles = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const core_1 = __webpack_require__(/*! @nestjs/core */ "@nestjs/core");
const clerk_accounts_1 = __webpack_require__(/*! @app/common/clerk-accounts */ "./libs/common/src/clerk-accounts.ts");
const common_2 = __webpack_require__(/*! @app/common */ "./libs/common/src/index.ts");
const Roles = (...roles) => (0, common_1.SetMetadata)('kricbuzz.roles', roles);
exports.Roles = Roles;
let AccountGuard = class AccountGuard {
    reflector;
    accounts;
    clerk;
    constructor(reflector, accounts, clerk) {
        this.reflector = reflector;
        this.accounts = accounts;
        this.clerk = clerk;
    }
    async canActivate(ctx) {
        const targets = [ctx.getHandler(), ctx.getClass()];
        const roles = this.reflector.getAllAndOverride('kricbuzz.roles', targets);
        if (this.reflector.getAllAndOverride(common_2.IS_PUBLIC_KEY, targets) &&
            !roles?.length)
            return true;
        const req = ctx.switchToHttp().getRequest();
        const id = req.user?.clerkId;
        if (!id)
            throw new common_1.UnauthorizedException();
        let row = await this.accounts.find(id);
        if (!row) {
            const u = await this.clerk.client.users
                .getUser(id)
                .catch((e) => {
                if (e?.status === 404)
                    throw new common_1.ForbiddenException();
                throw new common_1.ServiceUnavailableException('Clerk unavailable');
            });
            const primary = u.emailAddresses.find((a) => a.id === u.primaryEmailAddressId);
            await this.accounts.save({
                id,
                email: primary?.verification?.status === 'verified'
                    ? primary.emailAddress
                    : null,
                name: [u.firstName, u.lastName].filter(Boolean).join(' ') ||
                    u.username ||
                    null,
                image: u.imageUrl || null,
                blocked: Boolean(u.banned || u.locked),
                version: u.updatedAt,
            });
            row = await this.accounts.find(id);
        }
        if (!row ||
            row.deletedAt ||
            row.disabled ||
            row.clerkBlocked ||
            (roles?.length && !roles.includes(row.role)))
            throw new common_1.ForbiddenException();
        const { name, email, imageUrl, role } = row;
        Object.assign(req.user, { id: row.id, name, email, imageUrl, role });
        return true;
    }
};
exports.AccountGuard = AccountGuard;
exports.AccountGuard = AccountGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof core_1.Reflector !== "undefined" && core_1.Reflector) === "function" ? _a : Object, typeof (_b = typeof clerk_accounts_1.Accounts !== "undefined" && clerk_accounts_1.Accounts) === "function" ? _b : Object, typeof (_c = typeof common_2.ClerkService !== "undefined" && common_2.ClerkService) === "function" ? _c : Object])
], AccountGuard);


/***/ },

/***/ "./apps/api-gateway/src/ai.controller.ts"
/*!***********************************************!*\
  !*** ./apps/api-gateway/src/ai.controller.ts ***!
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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.AiController = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const common_2 = __webpack_require__(/*! @app/common */ "./libs/common/src/index.ts");
let AiController = class AiController {
    async forward(action, id, req, question) {
        const key = process.env.MATCH_INTERNAL_KEY;
        if (!key || key.length < 32)
            throw new common_1.ServiceUnavailableException();
        if (req && !req.user?.id)
            throw new common_1.UnauthorizedException();
        const response = await fetch('http://127.0.0.1:4007/internal/ai', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-match-key': key },
            body: JSON.stringify({ action, id, uid: req?.user?.id, question }),
            redirect: 'error',
            signal: AbortSignal.timeout(11000),
        }).catch(() => {
            throw new common_1.ServiceUnavailableException();
        });
        const body = (await response.json());
        if (!response.ok)
            throw new common_1.HttpException(body, response.status);
        return body;
    }
    feed(id) {
        return this.forward('feed', id);
    }
    list(id, req) {
        return this.forward('history', id, req);
    }
    ask(id, req, q) {
        return this.forward('ask', id, req, q);
    }
};
exports.AiController = AiController;
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)('feed'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], AiController.prototype, "feed", null);
__decorate([
    (0, common_1.Get)('questions'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], AiController.prototype, "list", null);
__decorate([
    (0, common_1.Post)('questions'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.Body)('question')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], AiController.prototype, "ask", null);
exports.AiController = AiController = __decorate([
    (0, common_1.Controller)('matches/:id/ai')
], AiController);


/***/ },

/***/ "./apps/api-gateway/src/app.controller.ts"
/*!************************************************!*\
  !*** ./apps/api-gateway/src/app.controller.ts ***!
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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.AppController = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const common_2 = __webpack_require__(/*! @app/common */ "./libs/common/src/index.ts");
const account_guard_1 = __webpack_require__(/*! ./account.guard */ "./apps/api-gateway/src/account.guard.ts");
let AppController = class AppController {
    health() {
        return {
            status: 'ok',
        };
    }
    getProfile(user) {
        return {
            user: {
                id: user.id,
                clerkId: user.clerkId,
                name: user.name,
                email: user.email,
                imageUrl: user.imageUrl,
                role: user.role.toLowerCase(),
            },
        };
    }
    adminCheck() {
        return {
            success: true,
            message: 'Admin access granted',
        };
    }
};
exports.AppController = AppController;
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)('health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "health", null);
__decorate([
    (0, common_1.Get)('auth/me'),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __param(0, (0, common_2.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AppController.prototype, "getProfile", null);
__decorate([
    (0, account_guard_1.Roles)('ADMIN'),
    (0, common_1.Get)('auth/admin-check'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AppController.prototype, "adminCheck", null);
exports.AppController = AppController = __decorate([
    (0, common_1.Controller)()
], AppController);


/***/ },

/***/ "./apps/api-gateway/src/app.module.ts"
/*!********************************************!*\
  !*** ./apps/api-gateway/src/app.module.ts ***!
  \********************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.AppModule = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const core_1 = __webpack_require__(/*! @nestjs/core */ "@nestjs/core");
const common_2 = __webpack_require__(/*! @app/common */ "./libs/common/src/index.ts");
const clerk_accounts_1 = __webpack_require__(/*! @app/common/clerk-accounts */ "./libs/common/src/clerk-accounts.ts");
const account_guard_1 = __webpack_require__(/*! ./account.guard */ "./apps/api-gateway/src/account.guard.ts");
const app_controller_1 = __webpack_require__(/*! ./app.controller */ "./apps/api-gateway/src/app.controller.ts");
const app_service_1 = __webpack_require__(/*! ./app.service */ "./apps/api-gateway/src/app.service.ts");
const matches_controller_1 = __webpack_require__(/*! ./matches.controller */ "./apps/api-gateway/src/matches.controller.ts");
const ws_proxy_1 = __webpack_require__(/*! ./ws-proxy */ "./apps/api-gateway/src/ws-proxy.ts");
const predictions_controller_1 = __webpack_require__(/*! ./predictions.controller */ "./apps/api-gateway/src/predictions.controller.ts");
const chat_controller_1 = __webpack_require__(/*! ./chat.controller */ "./apps/api-gateway/src/chat.controller.ts");
const ai_controller_1 = __webpack_require__(/*! ./ai.controller */ "./apps/api-gateway/src/ai.controller.ts");
const simulations_controller_1 = __webpack_require__(/*! ./simulations.controller */ "./apps/api-gateway/src/simulations.controller.ts");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({
                isGlobal: true,
            }),
            common_2.CommonModule,
            clerk_accounts_1.AccountsModule,
            ws_proxy_1.WsProxyModule,
        ],
        controllers: [
            app_controller_1.AppController,
            matches_controller_1.MatchesController,
            predictions_controller_1.PredictionsController,
            chat_controller_1.ChatController,
            ai_controller_1.AiController,
            simulations_controller_1.SimulationsController,
        ],
        providers: [
            app_service_1.AppService,
            {
                provide: core_1.APP_GUARD,
                useExisting: common_2.ClerkAuthGuard,
            },
            {
                provide: core_1.APP_GUARD,
                useClass: account_guard_1.AccountGuard,
            },
        ],
    })
], AppModule);


/***/ },

/***/ "./apps/api-gateway/src/app.service.ts"
/*!*********************************************!*\
  !*** ./apps/api-gateway/src/app.service.ts ***!
  \*********************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.AppService = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
let AppService = class AppService {
    getHello() {
        return 'Hello World!';
    }
};
exports.AppService = AppService;
exports.AppService = AppService = __decorate([
    (0, common_1.Injectable)()
], AppService);


/***/ },

/***/ "./apps/api-gateway/src/chat.controller.ts"
/*!*************************************************!*\
  !*** ./apps/api-gateway/src/chat.controller.ts ***!
  \*************************************************/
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
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.ChatController = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const common_2 = __webpack_require__(/*! @app/common */ "./libs/common/src/index.ts");
const account_guard_1 = __webpack_require__(/*! ./account.guard */ "./apps/api-gateway/src/account.guard.ts");
let ChatController = class ChatController {
    async call(action, params, req) {
        const key = process.env.MATCH_INTERNAL_KEY;
        if (!key || key.length < 32)
            throw new common_1.ServiceUnavailableException();
        if (req && !req.user?.id)
            throw new common_1.UnauthorizedException();
        const r = await fetch('http://127.0.0.1:4006/internal/chat', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-match-key': key },
            body: JSON.stringify({ action, uid: req?.user?.id, ...params }),
            signal: AbortSignal.timeout(8000),
            redirect: 'error',
        }).catch(() => {
            throw new common_1.ServiceUnavailableException();
        });
        const data = (await r.json());
        if (!r.ok)
            throw new common_1.HttpException(data, r.status);
        return data;
    }
    history(match, before) {
        return this.call('history', { match, before });
    }
    viewers(match) {
        return this.call('viewers', { match });
    }
    send(match, req, data) {
        return this.call('send', { match, data }, req);
    }
    pending(req) {
        return this.call('pending', {}, req);
    }
    remove(req, id) {
        return this.call('delete', { id }, req);
    }
    moderate(req, id, data) {
        return this.call('moderate', { id, data }, req);
    }
};
exports.ChatController = ChatController;
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)('matches/:id/chat'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Query)('before')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], ChatController.prototype, "history", null);
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)('matches/:id/viewers'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], ChatController.prototype, "viewers", null);
__decorate([
    (0, common_1.Post)('matches/:id/chat'),
    (0, common_1.HttpCode)(201),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], ChatController.prototype, "send", null);
__decorate([
    (0, account_guard_1.Roles)('ADMIN'),
    (0, common_1.Get)('chat/moderation/pending'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ChatController.prototype, "pending", null);
__decorate([
    (0, account_guard_1.Roles)('ADMIN'),
    (0, common_1.Delete)('chat/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], ChatController.prototype, "remove", null);
__decorate([
    (0, account_guard_1.Roles)('ADMIN'),
    (0, common_1.Patch)('chat/:id/moderate'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], ChatController.prototype, "moderate", null);
exports.ChatController = ChatController = __decorate([
    (0, common_1.Controller)()
], ChatController);


/***/ },

/***/ "./apps/api-gateway/src/matches.controller.ts"
/*!****************************************************!*\
  !*** ./apps/api-gateway/src/matches.controller.ts ***!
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
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.MatchesController = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const common_2 = __webpack_require__(/*! @app/common */ "./libs/common/src/index.ts");
const account_guard_1 = __webpack_require__(/*! ./account.guard */ "./apps/api-gateway/src/account.guard.ts");
let MatchesController = class MatchesController {
    async forward(id, path = '', method = 'GET') {
        if (id !== undefined && !/^[\w-]{1,64}$/.test(id))
            throw new common_1.BadRequestException('Invalid match id');
        const key = process.env.MATCH_INTERNAL_KEY;
        if (!key || key.length < 32)
            throw new common_1.ServiceUnavailableException('Check MATCH_INTERNAL_KEY');
        const base = process.env.MATCH_SERVICE_URL || 'http://127.0.0.1:4002';
        const url = base.replace(/\/$/, '') +
            '/internal/matches' +
            (id ? '/' + id : '') +
            path;
        try {
            const response = await fetch(url, {
                method,
                headers: { 'x-match-key': key },
                redirect: 'error',
                signal: AbortSignal.timeout(20000),
            });
            if ([400, 404, 409].includes(response.status))
                throw new common_1.HttpException(await response.json(), response.status);
            if (!response.ok)
                throw new common_1.ServiceUnavailableException('Match service unavailable');
            return (await response.json());
        }
        catch (e) {
            if (e instanceof common_1.HttpException)
                throw e;
            if (e instanceof Error && e.name === 'TimeoutError')
                throw new common_1.GatewayTimeoutException();
            throw new common_1.ServiceUnavailableException('Match service unreachable');
        }
    }
    list() {
        return this.forward();
    }
    detail(id) {
        return this.forward(id);
    }
    card(id) {
        return this.forward(id, '/scorecard');
    }
    balls(id, since = '0') {
        if (typeof since !== 'string' ||
            !/^\d+$/.test(since) ||
            Number(since) > 2147483647)
            throw new common_1.BadRequestException('since must be a nonnegative Int');
        return this.forward(id, '/balls?since=' + Number(since));
    }
    simulate(id) {
        return this.forward(id, '/simulate', 'POST');
    }
};
exports.MatchesController = MatchesController;
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)(),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], MatchesController.prototype, "list", null);
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)(':id'),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], MatchesController.prototype, "detail", null);
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)(':id/scorecard'),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], MatchesController.prototype, "card", null);
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)(':id/balls'),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Query)('since')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], MatchesController.prototype, "balls", null);
__decorate([
    (0, account_guard_1.Roles)('ADMIN'),
    (0, common_1.Post)(':id/simulate'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], MatchesController.prototype, "simulate", null);
exports.MatchesController = MatchesController = __decorate([
    (0, common_1.Controller)('matches')
], MatchesController);


/***/ },

/***/ "./apps/api-gateway/src/predictions.controller.ts"
/*!********************************************************!*\
  !*** ./apps/api-gateway/src/predictions.controller.ts ***!
  \********************************************************/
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
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.PredictionsController = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const common_2 = __webpack_require__(/*! @app/common */ "./libs/common/src/index.ts");
let PredictionsController = class PredictionsController {
    async call(action, id, req, pick) {
        const key = process.env.MATCH_INTERNAL_KEY;
        if (!key || key.length < 32)
            throw new common_1.ServiceUnavailableException();
        if (req && !req.user?.id)
            throw new common_1.UnauthorizedException();
        const res = await fetch('http://127.0.0.1:4005/internal/predictions', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-match-key': key },
            body: JSON.stringify({ action, id, userId: req?.user?.id, pick }),
            signal: AbortSignal.timeout(8000),
        }).catch(() => {
            throw new common_1.ServiceUnavailableException();
        });
        const data = (await res.json());
        if (!res.ok)
            throw new common_1.HttpException(data, res.status);
        return data;
    }
    questions(id) {
        return this.call('questions', id);
    }
    board(id) {
        return this.call('board', id);
    }
    global() {
        return this.call('global');
    }
    submit(req, pick) {
        return this.call('submit', undefined, req, pick);
    }
    history(req) {
        return this.call('history', undefined, req);
    }
    stats(req) {
        return this.call('stats', undefined, req);
    }
};
exports.PredictionsController = PredictionsController;
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)('matches/:id/questions'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], PredictionsController.prototype, "questions", null);
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)('matches/:id/leaderboard'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], PredictionsController.prototype, "board", null);
__decorate([
    (0, common_2.Public)(),
    (0, common_1.Get)('leaderboard/global'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], PredictionsController.prototype, "global", null);
__decorate([
    (0, common_1.Post)('predictions'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PredictionsController.prototype, "submit", null);
__decorate([
    (0, common_1.Get)('predictions/me'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PredictionsController.prototype, "history", null);
__decorate([
    (0, common_1.Get)('predictions/me/stats'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PredictionsController.prototype, "stats", null);
exports.PredictionsController = PredictionsController = __decorate([
    (0, common_1.Controller)()
], PredictionsController);


/***/ },

/***/ "./apps/api-gateway/src/simulations.controller.ts"
/*!********************************************************!*\
  !*** ./apps/api-gateway/src/simulations.controller.ts ***!
  \********************************************************/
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
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.SimulationsController = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const account_guard_1 = __webpack_require__(/*! ./account.guard */ "./apps/api-gateway/src/account.guard.ts");
let SimulationsController = class SimulationsController {
    async call(req, action, id, data) {
        if (req.user?.role !== 'ADMIN' || !req.user.id)
            throw new common_1.ForbiddenException();
        const key = process.env.MATCH_INTERNAL_KEY;
        if (!key || key.length < 32)
            throw new common_1.ServiceUnavailableException();
        const base = process.env.SIMULATOR_SERVICE_URL || 'http://127.0.0.1:4003';
        const r = await fetch(base + '/internal/simulations', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-match-key': key },
            body: JSON.stringify({ action, id, data, uid: req.user.id }),
            signal: AbortSignal.timeout(22000),
            redirect: 'error',
        }).catch(() => {
            throw new common_1.ServiceUnavailableException('Simulator offline');
        });
        const result = (await r.json());
        if (!r.ok)
            throw new common_1.HttpException(result, r.status);
        return result;
    }
    list(req) {
        return this.call(req, 'list');
    }
    create(req, data) {
        return this.call(req, 'create', undefined, data);
    }
    status(req, id) {
        return this.call(req, 'status', id);
    }
    config(req, id, data) {
        return this.call(req, 'config', id, data);
    }
    command(req, id, action) {
        if (!['start', 'pause', 'resume', 'stop'].includes(action))
            throw new common_1.BadRequestException();
        return this.call(req, action, id);
    }
};
exports.SimulationsController = SimulationsController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], SimulationsController.prototype, "list", null);
__decorate([
    (0, common_1.Post)(),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], SimulationsController.prototype, "create", null);
__decorate([
    (0, common_1.Get)(':id/status'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], SimulationsController.prototype, "status", null);
__decorate([
    (0, common_1.Patch)(':id/config'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], SimulationsController.prototype, "config", null);
__decorate([
    (0, common_1.Post)(':id/:action'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Param)('action')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], SimulationsController.prototype, "command", null);
exports.SimulationsController = SimulationsController = __decorate([
    (0, common_1.Controller)('simulations'),
    (0, account_guard_1.Roles)('ADMIN')
], SimulationsController);


/***/ },

/***/ "./apps/api-gateway/src/ws-proxy.ts"
/*!******************************************!*\
  !*** ./apps/api-gateway/src/ws-proxy.ts ***!
  \******************************************/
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
exports.WsProxyModule = exports.WsProxy = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const core_1 = __webpack_require__(/*! @nestjs/core */ "@nestjs/core");
const node_http_1 = __webpack_require__(/*! node:http */ "node:http");
let WsProxy = class WsProxy {
    host;
    sockets = new Set();
    server;
    constructor(host) {
        this.host = host;
    }
    onApplicationBootstrap() {
        this.server = this.host.httpAdapter.getHttpServer();
        this.server.on('upgrade', this.upgrade);
    }
    beforeApplicationShutdown() {
        this.server.off('upgrade', this.upgrade);
        for (const socket of this.sockets)
            socket.destroy();
    }
    upgrade = (req, socket, head) => {
        const fail = (code) => {
            if (!socket.destroyed)
                socket.end('HTTP/1.1 ' +
                    code +
                    '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        };
        socket.on('error', () => socket.destroy());
        const path = req.url || '';
        if (path.split('?')[0] !== '/ws')
            return fail('404 Not Found');
        const key = req.headers['sec-websocket-key'];
        if (req.method !== 'GET' ||
            req.headers.upgrade?.toLowerCase() !== 'websocket' ||
            !key ||
            req.headers['sec-websocket-version'] !== '13')
            return fail('400 Bad Request');
        if (req.headers.origin &&
            req.headers.origin !==
                new URL(process.env.CLIENT_URL || 'http://localhost:3000').origin)
            return fail('403 Forbidden');
        this.sockets.add(socket);
        const upstream = (0, node_http_1.request)({
            hostname: '127.0.0.1',
            port: Number(process.env.REALTIME_SERVICE_PORT || 4004),
            path,
            method: 'GET',
            agent: false,
            headers: {
                connection: 'Upgrade',
                upgrade: 'websocket',
                'sec-websocket-key': key,
                'sec-websocket-version': '13',
            },
        });
        socket.once('close', () => {
            this.sockets.delete(socket);
            upstream.destroy();
        });
        upstream.setTimeout(8000, () => upstream.destroy());
        upstream.on('error', () => fail('502 Bad Gateway'));
        upstream.on('response', (res) => {
            res.resume();
            fail(res.statusCode === 400 ? '400 Bad Request' : '503 Service Unavailable');
        });
        upstream.on('upgrade', (res, peer, extra) => {
            peer.setTimeout(0);
            if (socket.destroyed)
                return peer.destroy();
            peer.on('error', () => socket.destroy());
            peer.once('close', () => socket.end());
            socket.once('close', () => peer.destroy());
            socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ' +
                res.headers['sec-websocket-accept'] +
                '\r\n\r\n');
            if (extra.length)
                socket.write(extra);
            if (head.length)
                peer.write(head);
            peer.pipe(socket).pipe(peer);
        });
        upstream.end();
    };
};
exports.WsProxy = WsProxy;
exports.WsProxy = WsProxy = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof core_1.HttpAdapterHost !== "undefined" && core_1.HttpAdapterHost) === "function" ? _a : Object])
], WsProxy);
let WsProxyModule = class WsProxyModule {
};
exports.WsProxyModule = WsProxyModule;
exports.WsProxyModule = WsProxyModule = __decorate([
    (0, common_1.Module)({ providers: [WsProxy] })
], WsProxyModule);


/***/ },

/***/ "./libs/common/src/clerk-accounts.ts"
/*!*******************************************!*\
  !*** ./libs/common/src/clerk-accounts.ts ***!
  \*******************************************/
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
exports.AccountsModule = exports.Accounts = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const node_crypto_1 = __webpack_require__(/*! node:crypto */ "node:crypto");
const database_1 = __webpack_require__(/*! @app/database */ "./libs/database/src/index.ts");
let Accounts = class Accounts {
    db;
    constructor(db) {
        this.db = db;
    }
    async save(p) {
        const email = p.email?.trim().toLowerCase() || null;
        const blocked = p.blocked || !email;
        await this.db.$executeRaw `
 INSERT INTO "users" ("id","clerkId","email","name","imageUrl","clerkBlocked","clerkVersion","updatedAt")
 VALUES (${(0, node_crypto_1.randomUUID)()},${p.id},${email ?? p.id + '@pending.invalid'},${p.name},${p.image},${blocked},${BigInt(p.version)},NOW())
 ON CONFLICT ("clerkId") DO UPDATE SET
 "email"=EXCLUDED."email","name"=EXCLUDED."name","imageUrl"=EXCLUDED."imageUrl",
 "clerkBlocked"=EXCLUDED."clerkBlocked","clerkVersion"=EXCLUDED."clerkVersion","updatedAt"=NOW()
 WHERE "users"."deletedAt" IS NULL AND "users"."clerkVersion" < EXCLUDED."clerkVersion"`;
    }
    async remove(id) {
        await this.db.$executeRaw `
 INSERT INTO "users" ("id","clerkId","email","disabled","deletedAt","updatedAt")
 VALUES (${(0, node_crypto_1.randomUUID)()},${id},${id + '@deleted.invalid'},true,NOW(),NOW())
 ON CONFLICT ("clerkId") DO UPDATE SET
 "email"=EXCLUDED."email","name"=NULL,"imageUrl"=NULL,"disabled"=true,
 "role"='FAN',"deletedAt"=NOW(),"updatedAt"=NOW()
 WHERE "users"."deletedAt" IS NULL`;
    }
    find(clerkId) {
        return this.db.user.findUnique({
            where: { clerkId },
            select: {
                id: true,
                name: true,
                email: true,
                imageUrl: true,
                role: true,
                disabled: true,
                clerkBlocked: true,
                deletedAt: true,
            },
        });
    }
};
exports.Accounts = Accounts;
exports.Accounts = Accounts = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof database_1.DatabaseService !== "undefined" && database_1.DatabaseService) === "function" ? _a : Object])
], Accounts);
let AccountsModule = class AccountsModule {
};
exports.AccountsModule = AccountsModule;
exports.AccountsModule = AccountsModule = __decorate([
    (0, common_1.Module)({
        imports: [database_1.DatabaseModule],
        providers: [Accounts],
        exports: [Accounts],
    })
], AccountsModule);


/***/ },

/***/ "./libs/common/src/clerk/clerk.service.ts"
/*!************************************************!*\
  !*** ./libs/common/src/clerk/clerk.service.ts ***!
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
var _a;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.ClerkService = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const backend_1 = __webpack_require__(/*! @clerk/backend */ "@clerk/backend");
let ClerkService = class ClerkService {
    configService;
    client;
    constructor(configService) {
        this.configService = configService;
        this.client = (0, backend_1.createClerkClient)({
            secretKey: this.configService.getOrThrow('CLERK_SECRET_KEY'),
            publishableKey: this.configService.getOrThrow('CLERK_PUBLISHABLE_KEY'),
        });
    }
};
exports.ClerkService = ClerkService;
exports.ClerkService = ClerkService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof config_1.ConfigService !== "undefined" && config_1.ConfigService) === "function" ? _a : Object])
], ClerkService);


/***/ },

/***/ "./libs/common/src/common.module.ts"
/*!******************************************!*\
  !*** ./libs/common/src/common.module.ts ***!
  \******************************************/
(__unused_webpack_module, exports, __webpack_require__) {


var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.CommonModule = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const clerk_service_1 = __webpack_require__(/*! ./clerk/clerk.service */ "./libs/common/src/clerk/clerk.service.ts");
const clerk_auth_guard_1 = __webpack_require__(/*! ./guards/clerk-auth.guard */ "./libs/common/src/guards/clerk-auth.guard.ts");
let CommonModule = class CommonModule {
};
exports.CommonModule = CommonModule;
exports.CommonModule = CommonModule = __decorate([
    (0, common_1.Module)({
        imports: [config_1.ConfigModule],
        providers: [clerk_service_1.ClerkService, clerk_auth_guard_1.ClerkAuthGuard],
        exports: [clerk_service_1.ClerkService, clerk_auth_guard_1.ClerkAuthGuard],
    })
], CommonModule);


/***/ },

/***/ "./libs/common/src/decorators/current-user.decorator.ts"
/*!**************************************************************!*\
  !*** ./libs/common/src/decorators/current-user.decorator.ts ***!
  \**************************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.CurrentUser = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
exports.CurrentUser = (0, common_1.createParamDecorator)((data, context) => {
    const request = context.switchToHttp().getRequest();
    return data ? request.user[data] : request.user;
});


/***/ },

/***/ "./libs/common/src/decorators/public.decorator.ts"
/*!********************************************************!*\
  !*** ./libs/common/src/decorators/public.decorator.ts ***!
  \********************************************************/
(__unused_webpack_module, exports, __webpack_require__) {


Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.Public = exports.IS_PUBLIC_KEY = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
exports.IS_PUBLIC_KEY = 'isPublic';
const Public = () => (0, common_1.SetMetadata)(exports.IS_PUBLIC_KEY, true);
exports.Public = Public;


/***/ },

/***/ "./libs/common/src/guards/clerk-auth.guard.ts"
/*!****************************************************!*\
  !*** ./libs/common/src/guards/clerk-auth.guard.ts ***!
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
var _a, _b, _c;
Object.defineProperty(exports, "__esModule", ({ value: true }));
exports.ClerkAuthGuard = void 0;
const common_1 = __webpack_require__(/*! @nestjs/common */ "@nestjs/common");
const config_1 = __webpack_require__(/*! @nestjs/config */ "@nestjs/config");
const core_1 = __webpack_require__(/*! @nestjs/core */ "@nestjs/core");
const clerk_service_1 = __webpack_require__(/*! ../clerk/clerk.service */ "./libs/common/src/clerk/clerk.service.ts");
const public_decorator_1 = __webpack_require__(/*! ../decorators/public.decorator */ "./libs/common/src/decorators/public.decorator.ts");
let ClerkAuthGuard = class ClerkAuthGuard {
    clerkService;
    configService;
    reflector;
    constructor(clerkService, configService, reflector) {
        this.clerkService = clerkService;
        this.configService = configService;
        this.reflector = reflector;
    }
    async canActivate(context) {
        const isPublic = this.reflector.getAllAndOverride(public_decorator_1.IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic) {
            return true;
        }
        const request = context.switchToHttp().getRequest();
        const authorization = request.headers.authorization;
        if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
            throw new common_1.UnauthorizedException('Missing authentication token');
        }
        const origin = new URL(this.configService.getOrThrow('CLIENT_URL'))
            .origin;
        const clerkRequest = new Request('http://localhost/api', {
            headers: {
                authorization,
            },
        });
        const requestState = await this.clerkService.client.authenticateRequest(clerkRequest, {
            acceptsToken: 'session_token',
            authorizedParties: [origin],
        });
        if (!requestState.isAuthenticated) {
            throw new common_1.UnauthorizedException('Invalid or expired token');
        }
        const auth = requestState.toAuth();
        if (!auth.userId || !auth.sessionId || auth.sessionClaims.azp !== origin) {
            throw new common_1.UnauthorizedException('Invalid session');
        }
        request.user = {
            clerkId: auth.userId,
            sessionId: auth.sessionId,
        };
        return true;
    }
};
exports.ClerkAuthGuard = ClerkAuthGuard;
exports.ClerkAuthGuard = ClerkAuthGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [typeof (_a = typeof clerk_service_1.ClerkService !== "undefined" && clerk_service_1.ClerkService) === "function" ? _a : Object, typeof (_b = typeof config_1.ConfigService !== "undefined" && config_1.ConfigService) === "function" ? _b : Object, typeof (_c = typeof core_1.Reflector !== "undefined" && core_1.Reflector) === "function" ? _c : Object])
], ClerkAuthGuard);


/***/ },

/***/ "./libs/common/src/index.ts"
/*!**********************************!*\
  !*** ./libs/common/src/index.ts ***!
  \**********************************/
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
__exportStar(__webpack_require__(/*! ./common.module */ "./libs/common/src/common.module.ts"), exports);
__exportStar(__webpack_require__(/*! ./clerk/clerk.service */ "./libs/common/src/clerk/clerk.service.ts"), exports);
__exportStar(__webpack_require__(/*! ./guards/clerk-auth.guard */ "./libs/common/src/guards/clerk-auth.guard.ts"), exports);
__exportStar(__webpack_require__(/*! ./decorators/public.decorator */ "./libs/common/src/decorators/public.decorator.ts"), exports);
__exportStar(__webpack_require__(/*! ./decorators/current-user.decorator */ "./libs/common/src/decorators/current-user.decorator.ts"), exports);
__exportStar(__webpack_require__(/*! ./interfaces/authenticated-request.interface */ "./libs/common/src/interfaces/authenticated-request.interface.ts"), exports);


/***/ },

/***/ "./libs/common/src/interfaces/authenticated-request.interface.ts"
/*!***********************************************************************!*\
  !*** ./libs/common/src/interfaces/authenticated-request.interface.ts ***!
  \***********************************************************************/
(__unused_webpack_module, exports) {


Object.defineProperty(exports, "__esModule", ({ value: true }));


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
    graph: "2waFAdABEgoAALkDACALAAC6AwAgFgAAuAMAIO8BAAC1AwAw8AEAADkAEPEBAAC1AwAwigIBAAAAAY8CQAD3AgAhsQIBALYDACHMAgEAAAABzQIBAAAAAc4CAQC2AwAh0AIAALcD0AIi0QIgAPgCACHSAkAAigMAIdMCQAD3AgAh1AIgAPgCACHVAgQAiAMAIQEAAAABACAOCAIA9gIAIQkAAMYDACANAAC-AwAg7wEAANMDADDwAQAAAwAQ8QEAANMDADDyAQEA9QIAIY8CQAD3AgAhlwIBAPUCACGYAgIA9gIAIZ4CAgD2AgAhoAIAANQDoAIioQICAMwDACGiAkAAigMAIQQJAAD_BQAgDQAA_AUAIKECAADkAwAgogIAAOQDACAPCAIA9gIAIQkAAMYDACANAAC-AwAg7wEAANMDADDwAQAAAwAQ8QEAANMDADDyAQEA9QIAIY8CQAD3AgAhlwIBAPUCACGYAgIA9gIAIZ4CAgD2AgAhoAIAANQDoAIioQICAMwDACGiAkAAigMAIdoCAADSAwAgAwAAAAMAIAEAAAQAMAIAAAUAIBAHAAD5AgAgCAAA0QMAIAoAALkDACALAAC6AwAg7wEAAM8DADDwAQAABwAQ8QEAAM8DADDyAQEA9QIAIZgCAgD2AgAhvQJAAIoDACHCAgEA9QIAIcMCAQD1AgAhxAICAPYCACHGAgAA0APGAiLHAkAA9wIAIcgCAQC2AwAhBgcAAOADACAIAACCBgAgCgAA-gUAIAsAAPsFACC9AgAA5AMAIMgCAADkAwAgEQcAAPkCACAIAADRAwAgCgAAuQMAIAsAALoDACDvAQAAzwMAMPABAAAHABDxAQAAzwMAMPIBAQD1AgAhmAICAPYCACG9AkAAigMAIcICAQD1AgAhwwIBAPUCACHEAgIA9gIAIcYCAADQA8YCIscCQAD3AgAhyAIBALYDACHZAgAAzgMAIAMAAAAHACABAAAIADACAAAJACANBAAA-QIAIO8BAAD0AgAw8AEAAAsAEPEBAAD0AgAw8gEBAPUCACHzAQEA9QIAIfQBAgD2AgAh9QFAAPcCACH2AQIA9gIAIfcBAgD2AgAh-AECAPYCACH5AQIA9gIAIfoBIAD4AgAhAQAAAAsAIAEAAAAHACAPBAAAxwMAIAwAAM0DACDvAQAAywMAMPABAAAOABDxAQAAywMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAgBQQAAIAGACAMAACBBgAgvQIAAOQDACC_AgAA5AMAIMECAADkAwAgEAQAAMcDACAMAADNAwAg7wEAAMsDADDwAQAADgAQ8QEAAMsDADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG5AgIA9gIAIboCAgD2AgAhvQJAAIoDACG-AgEA9QIAIb8CAgDMAwAhwAICAPYCACHBAgAArgMAINgCAADKAwAgAwAAAA4AIAEAAA8AMAIAABAAIAwEAADHAwAgCQAAxgMAIO8BAADIAwAw8AEAABIAEPEBAADIAwAw8gEBAPUCACHzAQAAyQOeAiKKAgEA9QIAIY8CQAD3AgAhlwIBAPUCACGYAgIA9gIAIZwCAQD1AgAhAgQAAIAGACAJAAD_BQAgDAQAAMcDACAJAADGAwAg7wEAAMgDADDwAQAAEgAQ8QEAAMgDADDyAQEA9QIAIfMBAADJA54CIooCAQAAAAGPAkAA9wIAIZcCAQD1AgAhmAICAPYCACGcAgEA9QIAIQMAAAASACABAAATADACAAAUACANBAAAxwMAIAkAAMYDACDvAQAAxQMAMPABAAAWABDxAQAAxQMAMPIBAQD1AgAhigIBAPUCACGPAkAA9wIAIZcCAQD1AgAhmAICAPYCACGZAgIA9gIAIZoCAQD1AgAhmwIBALYDACEDBAAAgAYAIAkAAP8FACCbAgAA5AMAIA0EAADHAwAgCQAAxgMAIO8BAADFAwAw8AEAABYAEPEBAADFAwAw8gEBAPUCACGKAgEAAAABjwJAAPcCACGXAgEA9QIAIZgCAgD2AgAhmQICAPYCACGaAgEA9QIAIZsCAQC2AwAhAwAAABYAIAEAABcAMAIAABgAIAEAAAAOACABAAAAEgAgAQAAABYAIBAIAgD2AgAhDQAAxAMAIBUAAKADACAWAAC4AwAg7wEAAMIDADDwAQAAHQAQ8QEAAMIDADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG4AgAAwwO4AiK5AgIA9gIAIboCAgD2AgAhuwJAAIoDACG8AkAAigMAIb0CQACKAwAhBg0AAP4FACAVAADNBAAgFgAA-QUAILsCAADkAwAgvAIAAOQDACC9AgAA5AMAIBEIAgD2AgAhDQAAxAMAIBUAAKADACAWAAC4AwAg7wEAAMIDADDwAQAAHQAQ8QEAAMIDADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG4AgAAwwO4AiK5AgIA9gIAIboCAgD2AgAhuwJAAIoDACG8AkAAigMAIb0CQACKAwAh1wIAAMEDACADAAAAHQAgAQAAHgAwAgAAHwAgAQAAAB0AIBoIAgD2AgAhDQAAvgMAIBEAAMADACASAAC_AwAgEwAAvwMAIBQAAL8DACDvAQAAvAMAMPABAAAiABDxAQAAvAMAMPIBAQD1AgAhjwJAAPcCACGYAgIA9gIAIZ4CAgD2AgAhowICAPYCACGkAgEA9QIAIaUCAQD1AgAhpgIBAPUCACGnAgEAtgMAIakCAAC9A6kCI6oCAgD2AgAhqwICAPYCACGsAgIA9gIAIa0CAgD2AgAhrgICAPYCACGvAgAAiQMAILACAQC2AwAhCA0AAPwFACARAAD9BQAgEgAA_QUAIBMAAP0FACAUAAD9BQAgpwIAAOQDACCpAgAA5AMAILACAADkAwAgGwgCAPYCACENAAC-AwAgEQAAwAMAIBIAAL8DACATAAC_AwAgFAAAvwMAIO8BAAC8AwAw8AEAACIAEPEBAAC8AwAw8gEBAPUCACGPAkAA9wIAIZgCAgD2AgAhngICAPYCACGjAgIA9gIAIaQCAQD1AgAhpQIBAPUCACGmAgEA9QIAIacCAQC2AwAhqQIAAL0DqQIjqgICAPYCACGrAgIA9gIAIawCAgD2AgAhrQICAPYCACGuAgIA9gIAIa8CAACJAwAgsAIBALYDACHWAgAAuwMAIAMAAAAiACABAAAjADACAAAkACADAAAAIgAgAQAAIwAwAgAAJAAgAwAAACIAIAEAACMAMAIAACQAIAMAAAAiACABAAAjADACAAAkACADAAAAIgAgAQAAIwAwAgAAJAAgAQAAACIAIAEAAAAiACABAAAAIgAgAQAAACIAIAoOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACEBAAAALgAgAwAAAAMAIAEAAAQAMAIAAAUAIAEAAAAiACABAAAAAwAgAwAAABIAIAEAABMAMAIAABQAIAMAAAAWACABAAAXADACAAAYACABAAAAAwAgAQAAABIAIAEAAAAWACABAAAAAQAgEgoAALkDACALAAC6AwAgFgAAuAMAIO8BAAC1AwAw8AEAADkAEPEBAAC1AwAwigIBAPUCACGPAkAA9wIAIbECAQC2AwAhzAIBAPUCACHNAgEA9QIAIc4CAQC2AwAh0AIAALcD0AIi0QIgAPgCACHSAkAAigMAIdMCQAD3AgAh1AIgAPgCACHVAgQAiAMAIQYKAAD6BQAgCwAA-wUAIBYAAPkFACCxAgAA5AMAIM4CAADkAwAg0gIAAOQDACADAAAAOQAgAQAAOgAwAgAAAQAgAwAAADkAIAEAADoAMAIAAAEAIAMAAAA5ACABAAA6ADACAAABACAPCgAA9wUAIAsAAPgFACAWAAD2BQAgigIBAAAAAY8CQAAAAAGxAgEAAAABzAIBAAAAAc0CAQAAAAHOAgEAAAAB0AIAAADQAgLRAiAAAAAB0gJAAAAAAdMCQAAAAAHUAiAAAAAB1QIEAAAAAQEcAAA-ACAMigIBAAAAAY8CQAAAAAGxAgEAAAABzAIBAAAAAc0CAQAAAAHOAgEAAAAB0AIAAADQAgLRAiAAAAAB0gJAAAAAAdMCQAAAAAHUAiAAAAAB1QIEAAAAAQEcAABAADABHAAAQAAwDwoAANkFACALAADaBQAgFgAA2AUAIIoCAQDaAwAhjwJAANwDACGxAgEA8QMAIcwCAQDaAwAhzQIBANoDACHOAgEA8QMAIdACAADXBdACItECIADdAwAh0gJAAOsDACHTAkAA3AMAIdQCIADdAwAh1QIEAOoDACECAAAAAQAgHAAAQwAgDIoCAQDaAwAhjwJAANwDACGxAgEA8QMAIcwCAQDaAwAhzQIBANoDACHOAgEA8QMAIdACAADXBdACItECIADdAwAh0gJAAOsDACHTAkAA3AMAIdQCIADdAwAh1QIEAOoDACECAAAAOQAgHAAARQAgAgAAADkAIBwAAEUAIAMAAAABACAjAAA-ACAkAABDACABAAAAAQAgAQAAADkAIAgGAADSBQAgKQAA0wUAICoAANYFACArAADVBQAgLAAA1AUAILECAADkAwAgzgIAAOQDACDSAgAA5AMAIA_vAQAAsQMAMPABAABMABDxAQAAsQMAMIoCAQDnAgAhjwJAAOkCACGxAgEAjAMAIcwCAQDnAgAhzQIBAOcCACHOAgEAjAMAIdACAACyA9ACItECIADqAgAh0gJAAIADACHTAkAA6QIAIdQCIADqAgAh1QIEAP4CACEDAAAAOQAgAQAASwAwKAAATAAgAwAAADkAIAEAADoAMAIAAAEAIAkDAACvAwAgBQAAsAMAIO8BAACtAwAw8AEAAFIAEPEBAACtAwAwigIBAAAAAckCAgD2AgAhygICAPYCACHLAgAArgMAIAEAAABPACABAAAATwAgCQMAAK8DACAFAACwAwAg7wEAAK0DADDwAQAAUgAQ8QEAAK0DADCKAgEA9QIAIckCAgD2AgAhygICAPYCACHLAgAArgMAIAMDAADQBQAgBQAA0QUAIMsCAADkAwAgAwAAAFIAIAEAAFMAMAIAAE8AIAMAAABSACABAABTADACAABPACADAAAAUgAgAQAAUwAwAgAATwAgBgMAAM4FACAFAADPBQAgigIBAAAAAckCAgAAAAHKAgIAAAABywKAAAAAAQEcAABXACAEigIBAAAAAckCAgAAAAHKAgIAAAABywKAAAAAAQEcAABZADABHAAAWQAwBgMAALsFACAFAAC8BQAgigIBANoDACHJAgIA2wMAIcoCAgDbAwAhywKAAAAAAQIAAABPACAcAABcACAEigIBANoDACHJAgIA2wMAIcoCAgDbAwAhywKAAAAAAQIAAABSACAcAABeACACAAAAUgAgHAAAXgAgAwAAAE8AICMAAFcAICQAAFwAIAEAAABPACABAAAAUgAgBgYAALYFACApAAC3BQAgKgAAugUAICsAALkFACAsAAC4BQAgywIAAOQDACAH7wEAAKwDADDwAQAAZQAQ8QEAAKwDADCKAgEA5wIAIckCAgDoAgAhygICAOgCACHLAgAApgMAIAMAAABSACABAABkADAoAABlACADAAAAUgAgAQAAUwAwAgAATwAgAQAAAAkAIAEAAAAJACADAAAABwAgAQAACAAwAgAACQAgAwAAAAcAIAEAAAgAMAIAAAkAIAMAAAAHACABAAAIADACAAAJACANBwAAsgUAIAgAALMFACAKAAC0BQAgCwAAtQUAIPIBAQAAAAGYAgIAAAABvQJAAAAAAcICAQAAAAHDAgEAAAABxAICAAAAAcYCAAAAxgICxwJAAAAAAcgCAQAAAAEBHAAAbQAgCfIBAQAAAAGYAgIAAAABvQJAAAAAAcICAQAAAAHDAgEAAAABxAICAAAAAcYCAAAAxgICxwJAAAAAAcgCAQAAAAEBHAAAbwAwARwAAG8AMA0HAACKBQAgCAAAiwUAIAoAAIwFACALAACNBQAg8gEBANoDACGYAgIA2wMAIb0CQADrAwAhwgIBANoDACHDAgEA2gMAIcQCAgDbAwAhxgIAAIkFxgIixwJAANwDACHIAgEA8QMAIQIAAAAJACAcAAByACAJ8gEBANoDACGYAgIA2wMAIb0CQADrAwAhwgIBANoDACHDAgEA2gMAIcQCAgDbAwAhxgIAAIkFxgIixwJAANwDACHIAgEA8QMAIQIAAAAHACAcAAB0ACACAAAABwAgHAAAdAAgAwAAAAkAICMAAG0AICQAAHIAIAEAAAAJACABAAAABwAgBwYAAIQFACApAACFBQAgKgAAiAUAICsAAIcFACAsAACGBQAgvQIAAOQDACDIAgAA5AMAIAzvAQAAqAMAMPABAAB7ABDxAQAAqAMAMPIBAQDnAgAhmAICAOgCACG9AkAAgAMAIcICAQDnAgAhwwIBAOcCACHEAgIA6AIAIcYCAACpA8YCIscCQADpAgAhyAIBAIwDACEDAAAABwAgAQAAegAwKAAAewAgAwAAAAcAIAEAAAgAMAIAAAkAIAEAAAAQACABAAAAEAAgAwAAAA4AIAEAAA8AMAIAABAAIAMAAAAOACABAAAPADACAAAQACADAAAADgAgAQAADwAwAgAAEAAgDAQAAIIFACAMAACDBQAg8gEBAAAAAZgCAgAAAAG2AgIAAAABuQICAAAAAboCAgAAAAG9AkAAAAABvgIBAAAAAb8CAgAAAAHAAgIAAAABwQKAAAAAAQEcAACDAQAgCvIBAQAAAAGYAgIAAAABtgICAAAAAbkCAgAAAAG6AgIAAAABvQJAAAAAAb4CAQAAAAG_AgIAAAABwAICAAAAAcECgAAAAAEBHAAAhQEAMAEcAACFAQAwDAQAAPQEACAMAAD1BAAg8gEBANoDACGYAgIA2wMAIbYCAgDbAwAhuQICANsDACG6AgIA2wMAIb0CQADrAwAhvgIBANoDACG_AgIAhgQAIcACAgDbAwAhwQKAAAAAAQIAAAAQACAcAACIAQAgCvIBAQDaAwAhmAICANsDACG2AgIA2wMAIbkCAgDbAwAhugICANsDACG9AkAA6wMAIb4CAQDaAwAhvwICAIYEACHAAgIA2wMAIcECgAAAAAECAAAADgAgHAAAigEAIAIAAAAOACAcAACKAQAgAwAAABAAICMAAIMBACAkAACIAQAgAQAAABAAIAEAAAAOACAIBgAA7wQAICkAAPAEACAqAADzBAAgKwAA8gQAICwAAPEEACC9AgAA5AMAIL8CAADkAwAgwQIAAOQDACAN7wEAAKUDADDwAQAAkQEAEPEBAAClAwAw8gEBAOcCACGYAgIA6AIAIbYCAgDoAgAhuQICAOgCACG6AgIA6AIAIb0CQACAAwAhvgIBAOcCACG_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_AgAgsAIBAIwDACEDAAAAIgAgAQAA1gEAMCgAANcBACADAAAAIgAgAQAAIwAwAgAAJAAgAQAAAAUAIAEAAAAFACADAAAAAwAgAQAABAAwAgAABQAgAwAAAAMAIAEAAAQAMAIAAAUAIAMAAAADACABAAAEADACAAAFACALCAIAAAABCQAAigQAIA0AAIkEACDyAQEAAAABjwJAAAAAAZcCAQAAAAGYAgIAAAABngICAAAAAaACAAAAoAICoQICAAAAAaICQAAAAAEBHAAA3wEAIAkIAgAAAAHyAQEAAAABjwJAAAAAAZcCAQAAAAGYAgIAAAABngICAAAAAaACAAAAoAICoQICAAAAAaICQAAAAAEBHAAA4QEAMAEcAADhAQAwCwgCANsDACEJAACIBAAgDQAAhwQAIPIBAQDaAwAhjwJAANwDACGXAgEA2gMAIZgCAgDbAwAhngICANsDACGgAgAAhQSgAiKhAgIAhgQAIaICQADrAwAhAgAAAAUAIBwAAOQBACAJCAIA2wMAIfIBAQDaAwAhjwJAANwDACGXAgEA2gMAIZgCAgDbAwAhngICANsDACGgAgAAhQSgAiKhAgIAhgQAIaICQADrAwAhAgAAAAMAIBwAAOYBACACAAAAAwAgHAAA5gEAIAMAAAAFACAjAADfAQAgJAAA5AEAIAEAAAAFACABAAAAAwAgBwYAAIAEACApAACBBAAgKgAAhAQAICsAAIMEACAsAACCBAAgoQIAAOQDACCiAgAA5AMAIAwIAgDoAgAh7wEAAJMDADDwAQAA7QEAEPEBAACTAwAw8gEBAOcCACGPAkAA6QIAIZcCAQDnAgAhmAICAOgCACGeAgIA6AIAIaACAACUA6ACIqECAgCVAwAhogJAAIADACEDAAAAAwAgAQAA7AEAMCgAAO0BACADAAAAAwAgAQAABAAwAgAABQAgAQAAABQAIAEAAAAUACADAAAAEgAgAQAAEwAwAgAAFAAgAwAAABIAIAEAABMAMAIAABQAIAMAAAASACABAAATADACAAAUACAJBAAA_wMAIAkAAP4DACDyAQEAAAAB8wEAAACeAgKKAgEAAAABjwJAAAAAAZcCAQAAAAGYAgIAAAABnAIBAAAAAQEcAAD1AQAgB_IBAQAAAAHzAQAAAJ4CAooCAQAAAAGPAkAAAAABlwIBAAAAAZgCAgAAAAGcAgEAAAABARwAAPcBADABHAAA9wEAMAkEAAD9AwAgCQAA_AMAIPIBAQDaAwAh8wEAAPsDngIiigIBANoDACGPAkAA3AMAIZcCAQDaAwAhmAICANsDACGcAgEA2gMAIQIAAAAUACAcAAD6AQAgB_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_QIAMPABAACyAgAQ8QEAAP0CADCKAgEA5wIAIYsCBAD-AgAhjAIBAOcCACGNAgEA5wIAIY4CAAD_AgAgjwJAAOkCACGQAkAAgAMAIQMAAACfAgAgAQAAsQIAMCgAALICACADAAAAnwIAIAEAAKACADACAACcAgAgB-8BAAD7AgAw8AEAALgCABDxAQAA-wIAMIYCAQD1AgAhhwIBAPUCACGIAkAA9wIAIYkCAAD8AgAgAQAAALUCACABAAAAtQIAIAbvAQAA-wIAMPABAAC4AgAQ8QEAAPsCADCGAgEA9QIAIYcCAQD1AgAhiAJAAPcCACEAAwAAALgCACABAAC5AgAwAgAAtQIAIAMAAAC4AgAgAQAAuQIAMAIAALUCACADAAAAuAIAIAEAALkCADACAAC1AgAgA4YCAQAAAAGHAgEAAAABiAJAAAAAAQEcAAC9AgAgA4YCAQAAAAGHAgEAAAABiAJAAAAAAQEcAAC_AgAwARwAAL8CADADhgIBANoDACGHAgEA2gMAIYgCQADcAwAhAgAAALUCACAcAADCAgAgA4YCAQDaAwAhhwIBANoDACGIAkAA3AMAIQIAAAC4AgAgHAAAxAIAIAIAAAC4AgAgHAAAxAIAIAMAAAC1AgAgIwAAvQIAICQAAMICACABAAAAtQIAIAEAAAC4AgAgAwYAAOEDACArAADjAwAgLAAA4gMAIAbvAQAA-gIAMPABAADLAgAQ8QEAAPoCADCGAgEA5wIAIYcCAQDnAgAhiAJAAOkCACEDAAAAuAIAIAEAAMoCADAoAADLAgAgAwAAALgCACABAAC5AgAwAgAAtQIAIA0EAAD5AgAg7wEAAPQCADDwAQAACwAQ8QEAAPQCADDyAQEAAAAB8wEBAPUCACH0AQIA9gIAIfUBQAD3AgAh9gECAPYCACH3AQIA9gIAIfgBAgD2AgAh-QECAPYCACH6ASAA-AIAIQEAAADOAgAgAQAAAM4CACABBAAA4AMAIAMAAAALACABAADRAgAwAgAAzgIAIAMAAAALACABAADRAgAwAgAAzgIAIAMAAAALACABAADRAgAwAgAAzgIAIAoEAADfAwAg8gEBAAAAAfMBAQAAAAH0AQIAAAAB9QFAAAAAAfYBAgAAAAH3AQIAAAAB-AECAAAAAfkBAgAAAAH6ASAAAAABARwAANUCACAJ8gEBAAAAAfMBAQAAAAH0AQIAAAAB9QFAAAAAAfYBAgAAAAH3AQIAAAAB-AECAAAAAfkBAgAAAAH6ASAAAAABARwAANcCADABHAAA1wIAMAoEAADeAwAg8gEBANoDACHzAQEA2gMAIfQBAgDbAwAh9QFAANwDACH2AQIA2wMAIfcBAgDbAwAh-AECANsDACH5AQIA2wMAIfoBIADdAwAhAgAAAM4CACAcAADaAgAgCfIBAQDaAwAh8wEBANoDACH0AQIA2wMAIfUBQADcAwAh9gECANsDACH3AQIA2wMAIfgBAgDbAwAh-QECANsDACH6ASAA3QMAIQIAAAALACAcAADcAgAgAgAAAAsAIBwAANwCACADAAAAzgIAICMAANUCACAkAADaAgAgAQAAAM4CACABAAAACwAgBQYAANUDACApAADWAwAgKgAA2QMAICsAANgDACAsAADXAwAgDO8BAADmAgAw8AEAAOMCABDxAQAA5gIAMPIBAQDnAgAh8wEBAOcCACH0AQIA6AIAIfUBQADpAgAh9gECAOgCACH3AQIA6AIAIfgBAgDoAgAh-QECAOgCACH6ASAA6gIAIQMAAAALACABAADiAgAwKAAA4wIAIAMAAAALACABAADRAgAwAgAAzgIAIAzvAQAA5gIAMPABAADjAgAQ8QEAAOYCADDyAQEA5wIAIfMBAQDnAgAh9AECAOgCACH1AUAA6QIAIfYBAgDoAgAh9wECAOgCACH4AQIA6AIAIfkBAgDoAgAh-gEgAOoCACEOBgAA7AIAICsAAPMCACAsAADzAgAg-wEBAAAAAfwBAQDyAgAh_QEBAAAABP4BAQAAAAT_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABDQYAAOwCACApAADxAgAgKgAA7AIAICsAAOwCACAsAADsAgAg-wECAAAAAfwBAgDwAgAh_QECAAAABP4BAgAAAAT_AQIAAAABgAICAAAAAYECAgAAAAGCAgIAAAABCwYAAOwCACArAADvAgAgLAAA7wIAIPsBQAAAAAH8AUAA7gIAIf0BQAAAAAT-AUAAAAAE_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQUGAADsAgAgKwAA7QIAICwAAO0CACD7ASAAAAAB_AEgAOsCACEFBgAA7AIAICsAAO0CACAsAADtAgAg-wEgAAAAAfwBIADrAgAhCPsBAgAAAAH8AQIA7AIAIf0BAgAAAAT-AQIAAAAE_wECAAAAAYACAgAAAAGBAgIAAAABggICAAAAAQL7ASAAAAAB_AEgAO0CACELBgAA7AIAICsAAO8CACAsAADvAgAg-wFAAAAAAfwBQADuAgAh_QFAAAAABP4BQAAAAAT_AUAAAAABgAJAAAAAAYECQAAAAAGCAkAAAAABCPsBQAAAAAH8AUAA7wIAIf0BQAAAAAT-AUAAAAAE_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQ0GAADsAgAgKQAA8QIAICoAAOwCACArAADsAgAgLAAA7AIAIPsBAgAAAAH8AQIA8AIAIf0BAgAAAAT-AQIAAAAE_wECAAAAAYACAgAAAAGBAgIAAAABggICAAAAAQj7AQgAAAAB_AEIAPECACH9AQgAAAAE_gEIAAAABP8BCAAAAAGAAggAAAABgQIIAAAAAYICCAAAAAEOBgAA7AIAICsAAPMCACAsAADzAgAg-wEBAAAAAfwBAQDyAgAh_QEBAAAABP4BAQAAAAT_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABC_sBAQAAAAH8AQEA8wIAIf0BAQAAAAT-AQEAAAAE_wEBAAAAAYACAQAAAAGBAgEAAAABggIBAAAAAYMCAQAAAAGEAgEAAAABhQIBAAAAAQ0EAAD5AgAg7wEAAPQCADDwAQAACwAQ8QEAAPQCADDyAQEA9QIAIfMBAQD1AgAh9AECAPYCACH1AUAA9wIAIfYBAgD2AgAh9wECAPYCACH4AQIA9gIAIfkBAgD2AgAh-gEgAPgCACEL-wEBAAAAAfwBAQDzAgAh_QEBAAAABP4BAQAAAAT_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABCPsBAgAAAAH8AQIA7AIAIf0BAgAAAAT-AQIAAAAE_wECAAAAAYACAgAAAAGBAgIAAAABggICAAAAAQj7AUAAAAAB_AFAAO8CACH9AUAAAAAE_gFAAAAABP8BQAAAAAGAAkAAAAABgQJAAAAAAYICQAAAAAEC-wEgAAAAAfwBIADtAgAhCwMAAK8DACAFAACwAwAg7wEAAK0DADDwAQAAUgAQ8QEAAK0DADCKAgEA9QIAIckCAgD2AgAhygICAPYCACHLAgAArgMAINsCAABSACDcAgAAUgAgBu8BAAD6AgAw8AEAAMsCABDxAQAA-gIAMIYCAQDnAgAhhwIBAOcCACGIAkAA6QIAIQbvAQAA-wIAMPABAAC4AgAQ8QEAAPsCADCGAgEA9QIAIYcCAQD1AgAhiAJAAPcCACEChgIBAAAAAYcCAQAAAAEK7wEAAP0CADDwAQAAsgIAEPEBAAD9AgAwigIBAOcCACGLAgQA_gIAIYwCAQDnAgAhjQIBAOcCACGOAgAA_wIAII8CQADpAgAhkAJAAIADACENBgAA7AIAICkAAPECACAqAACGAwAgKwAAhgMAICwAAIYDACD7AQQAAAAB_AEEAIUDACH9AQQAAAAE_gEEAAAABP8BBAAAAAGAAgQAAAABgQIEAAAAAYICBAAAAAEPBgAA7AIAICsAAIQDACAsAACEAwAg-wGAAAAAAfwBgAAAAAH_AYAAAAABgAKAAAAAAYECgAAAAAGCAoAAAAABkQIBAAAAAZICAQAAAAGTAgEAAAABlAKAAAAAAZUCgAAAAAGWAoAAAAABCwYAAIIDACArAACDAwAgLAAAgwMAIPsBQAAAAAH8AUAAgQMAIf0BQAAAAAX-AUAAAAAF_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQsGAACCAwAgKwAAgwMAICwAAIMDACD7AUAAAAAB_AFAAIEDACH9AUAAAAAF_gFAAAAABf8BQAAAAAGAAkAAAAABgQJAAAAAAYICQAAAAAEI-wECAAAAAfwBAgCCAwAh_QECAAAABf4BAgAAAAX_AQIAAAABgAICAAAAAYECAgAAAAGCAgIAAAABCPsBQAAAAAH8AUAAgwMAIf0BQAAAAAX-AUAAAAAF_wFAAAAAAYACQAAAAAGBAkAAAAABggJAAAAAAQz7AYAAAAAB_AGAAAAAAf8BgAAAAAGAAoAAAAABgQKAAAAAAYICgAAAAAGRAgEAAAABkgIBAAAAAZMCAQAAAAGUAoAAAAABlQKAAAAAAZYCgAAAAAENBgAA7AIAICkAAPECACAqAACGAwAgKwAAhgMAICwAAIYDACD7AQQAAAAB_AEEAIUDACH9AQQAAAAE_gEEAAAABP8BBAAAAAGAAgQAAAABgQIEAAAAAYICBAAAAAEI-wEEAAAAAfwBBACGAwAh_QEEAAAABP4BBAAAAAT_AQQAAAABgAIEAAAAAYECBAAAAAGCAgQAAAABCu8BAACHAwAw8AEAAJ8CABDxAQAAhwMAMIoCAQD1AgAhiwIEAIgDACGMAgEA9QIAIY0CAQD1AgAhjgIAAIkDACCPAkAA9wIAIZACQACKAwAhCPsBBAAAAAH8AQQAhgMAIf0BBAAAAAT-AQQAAAAE_wEEAAAAAYACBAAAAAGBAgQAAAABggIEAAAAAQz7AYAAAAAB_AGAAAAAAf8BgAAAAAGAAoAAAAABgQKAAAAAAYICgAAAAAGRAgEAAAABkgIBAAAAAZMCAQAAAAGUAoAAAAABlQKAAAAAAZYCgAAAAAEI-wFAAAAAAfwBQACDAwAh_QFAAAAABf4BQAAAAAX_AUAAAAABgAJAAAAAAYECQAAAAAGCAkAAAAABC-8BAACLAwAw8AEAAJkCABDxAQAAiwMAMPIBAQDnAgAhigIBAOcCACGPAkAA6QIAIZcCAQDnAgAhmAICAOgCACGZAgIA6AIAIZoCAQDnAgAhmwIBAIwDACEOBgAAggMAICsAAI4DACAsAACOAwAg-wEBAAAAAfwBAQCNAwAh_QEBAAAABf4BAQAAAAX_AQEAAAABgAIBAAAAAYECAQAAAAGCAgEAAAABgwIBAAAAAYQCAQAAAAGFAgEAAAABDgYAAIIDACArAACOAwAgLAAAjgMAIPsBAQAAAAH8AQEAjQMAIf0BAQAAAAX-AQEAAAAF_wEBAAAAAYACAQAAAAGBAgEAAAABggIBAAAAAYMCAQAAAAGEAgEAAAABhQIBAAAAAQv7AQEAAAAB_AEBAI4DACH9AQEAAAAF_gEBAAAABf8BAQAAAAGAAgEAAAABgQIBAAAAAYICAQAAAAGDAgEAAAABhAIBAAAAAYUCAQAAAAEK7wEAAI8DADDwAQAAgwIAEPEBAACPAwAw8gEBAOcCACHzAQAAkAOeAiKKAgEA5wIAIY8CQADpAgAhlwIBAOcCACGYAgIA6AIAIZwCAQDnAgAhBwYAAOwCACArAACSAwAgLAAAkgMAIPsBAAAAngIC_AEAAJEDngIi_QEAAACeAgj-AQAAAJ4CCAcGAADsAgAgKwAAkgMAICwAAJIDACD7AQAAAJ4CAvwBAACRA54CIv0BAAAAngII_gEAAACeAggE-wEAAACeAgL8AQAAkgOeAiL9AQAAAJ4CCP4BAAAAngIIDAgCAOgCACHvAQAAkwMAMPABAADtAQAQ8QEAAJMDADDyAQEA5wIAIY8CQADpAgAhlwIBAOcCACGYAgIA6AIAIZ4CAgDoAgAhoAIAAJQDoAIioQICAJUDACGiAkAAgAMAIQcGAADsAgAgKwAAmQMAICwAAJkDACD7AQAAAKACAvwBAACYA6ACIv0BAAAAoAII_gEAAACgAggNBgAAggMAICkAAJcDACAqAACCAwAgKwAAggMAICwAAIIDACD7AQIAAAAB_AECAJYDACH9AQIAAAAF_gECAAAABf8BAgAAAAGAAgIAAAABgQICAAAAAYICAgAAAAENBgAAggMAICkAAJcDACAqAACCAwAgKwAAggMAICwAAIIDACD7AQIAAAAB_AECAJYDACH9AQIAAAAF_gECAAAABf8BAgAAAAGAAgIAAAABgQICAAAAAYICAgAAAAEI-wEIAAAAAfwBCACXAwAh_QEIAAAABf4BCAAAAAX_AQgAAAABgAIIAAAAAYECCAAAAAGCAggAAAABBwYAAOwCACArAACZAwAgLAAAmQMAIPsBAAAAoAIC_AEAAJgDoAIi_QEAAACgAgj-AQAAAKACCAT7AQAAAKACAvwBAACZA6ACIv0BAAAAoAII_gEAAACgAggVCAIA6AIAIe8BAACaAwAw8AEAANcBABDxAQAAmgMAMPIBAQDnAgAhjwJAAOkCACGYAgIA6AIAIZ4CAgDoAgAhowICAOgCACGkAgEA5wIAIaUCAQDnAgAhpgIBAOcCACGnAgEAjAMAIakCAACbA6kCI6oCAgDoAgAhqwICAOgCACGsAgIA6AIAIa0CAgDoAgAhrgICAOgCACGvAgAA_wIAILACAQCMAwAhBwYAAIIDACArAACdAwAgLAAAnQMAIPsBAAAAqQID_AEAAJwDqQIj_QEAAACpAgn-AQAAAKkCCQcGAACCAwAgKwAAnQMAICwAAJ0DACD7AQAAAKkCA_wBAACcA6kCI_0BAAAAqQIJ_gEAAACpAgkE-wEAAACpAgP8AQAAnQOpAiP9AQAAAKkCCf4BAAAAqQIJBu8BAACeAwAw8AEAAL8BABDxAQAAngMAMIoCAQDnAgAhsQIBAOcCACGyAgEA5wIAIQoOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACEDswIAACIAILQCAAAiACC1AgAAIgAgDQgCAOgCACHvAQAAoQMAMPABAACnAQAQ8QEAAKEDADDyAQEA5wIAIZgCAgDoAgAhtgICAOgCACG4AgAAogO4AiK5AgIA6AIAIboCAgDoAgAhuwJAAIADACG8AkAAgAMAIb0CQACAAwAhBwYAAOwCACArAACkAwAgLAAApAMAIPsBAAAAuAIC_AEAAKMDuAIi_QEAAAC4Agj-AQAAALgCCAcGAADsAgAgKwAApAMAICwAAKQDACD7AQAAALgCAvwBAACjA7gCIv0BAAAAuAII_gEAAAC4AggE-wEAAAC4AgL8AQAApAO4AiL9AQAAALgCCP4BAAAAuAIIDe8BAAClAwAw8AEAAJEBABDxAQAApQMAMPIBAQDnAgAhmAICAOgCACG2AgIA6AIAIbkCAgDoAgAhugICAOgCACG9AkAAgAMAIb4CAQDnAgAhvwICAJUDACHAAgIA6AIAIcECAACmAwAgDwYAAIIDACArAACnAwAgLAAApwMAIPsBgAAAAAH8AYAAAAAB_wGAAAAAAYACgAAAAAGBAoAAAAABggKAAAAAAZECAQAAAAGSAgEAAAABkwIBAAAAAZQCgAAAAAGVAoAAAAABlgKAAAAAAQz7AYAAAAAB_AGAAAAAAf8BgAAAAAGAAoAAAAABgQKAAAAAAYICgAAAAAGRAgEAAAABkgIBAAAAAZMCAQAAAAGUAoAAAAABlQKAAAAAAZYCgAAAAAEM7wEAAKgDADDwAQAAewAQ8QEAAKgDADDyAQEA5wIAIZgCAgDoAgAhvQJAAIADACHCAgEA5wIAIcMCAQDnAgAhxAICAOgCACHGAgAAqQPGAiLHAkAA6QIAIcgCAQCMAwAhBwYAAOwCACArAACrAwAgLAAAqwMAIPsBAAAAxgIC_AEAAKoDxgIi_QEAAADGAgj-AQAAAMYCCAcGAADsAgAgKwAAqwMAICwAAKsDACD7AQAAAMYCAvwBAACqA8YCIv0BAAAAxgII_gEAAADGAggE-wEAAADGAgL8AQAAqwPGAiL9AQAAAMYCCP4BAAAAxgIIB-8BAACsAwAw8AEAAGUAEPEBAACsAwAwigIBAOcCACHJAgIA6AIAIcoCAgDoAgAhywIAAKYDACAJAwAArwMAIAUAALADACDvAQAArQMAMPABAABSABDxAQAArQMAMIoCAQD1AgAhyQICAPYCACHKAgIA9gIAIcsCAACuAwAgDPsBgAAAAAH8AYAAAAAB_wGAAAAAAYACgAAAAAGBAoAAAAABggKAAAAAAZECAQAAAAGSAgEAAAABkwIBAAAAAZQCgAAAAAGVAoAAAAABlgKAAAAAAQOzAgAABwAgtAIAAAcAILUCAAAHACAPBAAA-QIAIO8BAAD0AgAw8AEAAAsAEPEBAAD0AgAw8gEBAPUCACHzAQEA9QIAIfQBAgD2AgAh9QFAAPcCACH2AQIA9gIAIfcBAgD2AgAh-AECAPYCACH5AQIA9gIAIfoBIAD4AgAh2wIAAAsAINwCAAALACAP7wEAALEDADDwAQAATAAQ8QEAALEDADCKAgEA5wIAIY8CQADpAgAhsQIBAIwDACHMAgEA5wIAIc0CAQDnAgAhzgIBAIwDACHQAgAAsgPQAiLRAiAA6gIAIdICQACAAwAh0wJAAOkCACHUAiAA6gIAIdUCBAD-AgAhBwYAAOwCACArAAC0AwAgLAAAtAMAIPsBAAAA0AIC_AEAALMD0AIi_QEAAADQAgj-AQAAANACCAcGAADsAgAgKwAAtAMAICwAALQDACD7AQAAANACAvwBAACzA9ACIv0BAAAA0AII_gEAAADQAggE-wEAAADQAgL8AQAAtAPQAiL9AQAAANACCP4BAAAA0AIIEgoAALkDACALAAC6AwAgFgAAuAMAIO8BAAC1AwAw8AEAADkAEPEBAAC1AwAwigIBAPUCACGPAkAA9wIAIbECAQC2AwAhzAIBAPUCACHNAgEA9QIAIc4CAQC2AwAh0AIAALcD0AIi0QIgAPgCACHSAkAAigMAIdMCQAD3AgAh1AIgAPgCACHVAgQAiAMAIQv7AQEAAAAB_AEBAI4DACH9AQEAAAAF_gEBAAAABf8BAQAAAAGAAgEAAAABgQIBAAAAAYICAQAAAAGDAgEAAAABhAIBAAAAAYUCAQAAAAEE-wEAAADQAgL8AQAAtAPQAiL9AQAAANACCP4BAAAA0AIIA7MCAAADACC0AgAAAwAgtQIAAAMAIAOzAgAAEgAgtAIAABIAILUCAAASACADswIAABYAILQCAAAWACC1AgAAFgAgAvIBAQAAAAGjAgIAAAABGggCAPYCACENAAC-AwAgEQAAwAMAIBIAAL8DACATAAC_AwAgFAAAvwMAIO8BAAC8AwAw8AEAACIAEPEBAAC8AwAw8gEBAPUCACGPAkAA9wIAIZgCAgD2AgAhngICAPYCACGjAgIA9gIAIaQCAQD1AgAhpQIBAPUCACGmAgEA9QIAIacCAQC2AwAhqQIAAL0DqQIjqgICAPYCACGrAgIA9gIAIawCAgD2AgAhrQICAPYCACGuAgIA9gIAIa8CAACJAwAgsAIBALYDACEE-wEAAACpAgP8AQAAnQOpAiP9AQAAAKkCCf4BAAAAqQIJEggCAPYCACENAADEAwAgFQAAoAMAIBYAALgDACDvAQAAwgMAMPABAAAdABDxAQAAwgMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbgCAADDA7gCIrkCAgD2AgAhugICAPYCACG7AkAAigMAIbwCQACKAwAhvQJAAIoDACHbAgAAHQAg3AIAAB0AIAwOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACHbAgAALgAg3AIAAC4AIAwOAACgAwAgDwAAoAMAIBAAAKADACARAACgAwAg7wEAAJ8DADDwAQAALgAQ8QEAAJ8DADCKAgEA9QIAIbECAQD1AgAhsgIBAPUCACHbAgAALgAg3AIAAC4AIAQIAgAAAAHyAQEAAAABmAICAAAAAbYCAgAAAAEQCAIA9gIAIQ0AAMQDACAVAACgAwAgFgAAuAMAIO8BAADCAwAw8AEAAB0AEPEBAADCAwAw8gEBAPUCACGYAgIA9gIAIbYCAgD2AgAhuAIAAMMDuAIiuQICAPYCACG6AgIA9gIAIbsCQACKAwAhvAJAAIoDACG9AkAAigMAIQT7AQAAALgCAvwBAACkA7gCIv0BAAAAuAII_gEAAAC4AggRBAAAxwMAIAwAAM0DACDvAQAAywMAMPABAAAOABDxAQAAywMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAg2wIAAA4AINwCAAAOACANBAAAxwMAIAkAAMYDACDvAQAAxQMAMPABAAAWABDxAQAAxQMAMPIBAQD1AgAhigIBAPUCACGPAkAA9wIAIZcCAQD1AgAhmAICAPYCACGZAgIA9gIAIZoCAQD1AgAhmwIBALYDACEUCgAAuQMAIAsAALoDACAWAAC4AwAg7wEAALUDADDwAQAAOQAQ8QEAALUDADCKAgEA9QIAIY8CQAD3AgAhsQIBALYDACHMAgEA9QIAIc0CAQD1AgAhzgIBALYDACHQAgAAtwPQAiLRAiAA-AIAIdICQACKAwAh0wJAAPcCACHUAiAA-AIAIdUCBACIAwAh2wIAADkAINwCAAA5ACASBwAA-QIAIAgAANEDACAKAAC5AwAgCwAAugMAIO8BAADPAwAw8AEAAAcAEPEBAADPAwAw8gEBAPUCACGYAgIA9gIAIb0CQACKAwAhwgIBAPUCACHDAgEA9QIAIcQCAgD2AgAhxgIAANADxgIixwJAAPcCACHIAgEAtgMAIdsCAAAHACDcAgAABwAgDAQAAMcDACAJAADGAwAg7wEAAMgDADDwAQAAEgAQ8QEAAMgDADDyAQEA9QIAIfMBAADJA54CIooCAQD1AgAhjwJAAPcCACGXAgEA9QIAIZgCAgD2AgAhnAIBAPUCACEE-wEAAACeAgL8AQAAkgOeAiL9AQAAAJ4CCP4BAAAAngIIA_IBAQAAAAGYAgIAAAABtgICAAAAAQ8EAADHAwAgDAAAzQMAIO8BAADLAwAw8AEAAA4AEPEBAADLAwAw8gEBAPUCACGYAgIA9gIAIbYCAgD2AgAhuQICAPYCACG6AgIA9gIAIb0CQACKAwAhvgIBAPUCACG_AgIAzAMAIcACAgD2AgAhwQIAAK4DACAI-wECAAAAAfwBAgCCAwAh_QECAAAABf4BAgAAAAX_AQIAAAABgAICAAAAAYECAgAAAAGCAgIAAAABA7MCAAAdACC0AgAAHQAgtQIAAB0AIALyAQEAAAABmAICAAAAARAHAAD5AgAgCAAA0QMAIAoAALkDACALAAC6AwAg7wEAAM8DADDwAQAABwAQ8QEAAM8DADDyAQEA9QIAIZgCAgD2AgAhvQJAAIoDACHCAgEA9QIAIcMCAQD1AgAhxAICAPYCACHGAgAA0APGAiLHAkAA9wIAIcgCAQC2AwAhBPsBAAAAxgIC_AEAAKsDxgIi_QEAAADGAgj-AQAAAMYCCAOzAgAADgAgtAIAAA4AILUCAAAOACAFCAIAAAAB8gEBAAAAAZcCAQAAAAGYAgIAAAABngICAAAAAQ4IAgD2AgAhCQAAxgMAIA0AAL4DACDvAQAA0wMAMPABAAADABDxAQAA0wMAMPIBAQD1AgAhjwJAAPcCACGXAgEA9QIAIZgCAgD2AgAhngICAPYCACGgAgAA1AOgAiKhAgIAzAMAIaICQACKAwAhBPsBAAAAoAIC_AEAAJkDoAIi_QEAAACgAgj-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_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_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-AQAMN8CAAD5BAAg4AIAAPoEADDhAgAA-gQAMOICAAD6BAAw4wIAAPoEADDkAgAA_AQAMOUCAAD9BAAwCRUAAO0EACAWAADuBAAgtgICAAAAAbgCAAAAuAICuQICAAAAAboCAgAAAAG7AkAAAAABvAJAAAAAAb0CQAAAAAECAAAAHwAgIwAAgQUAIAMAAAAfACAjAACBBQAgJAAAgAUAIAEcAACRBgAwEQgCAPYCACENAADEAwAgFQAAoAMAIBYAALgDACDvAQAAwgMAMPABAAAdABDxAQAAwgMAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbgCAADDA7gCIrkCAgD2AgAhugICAPYCACG7AkAAigMAIbwCQACKAwAhvQJAAIoDACHXAgAAwQMAIAIAAAAfACAcAACABQAgAgAAAP4EACAcAAD_BAAgDQgCAPYCACHvAQAA_QQAMPABAAD-BAAQ8QEAAP0EADDyAQEA9QIAIZgCAgD2AgAhtgICAPYCACG4AgAAwwO4AiK5AgIA9gIAIboCAgD2AgAhuwJAAIoDACG8AkAAigMAIb0CQACKAwAhDQgCAPYCACHvAQAA_QQAMPABAAD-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_AMAIPMBAAD7A54CIooCAQDaAwAhjwJAANwDACGXAgEA2gMAIZwCAQDaAwAhBgkAAP4DACDzAQAAAJ4CAooCAQAAAAGPAkAAAAABlwIBAAAAAZwCAQAAAAEJDAAAgwUAILYCAgAAAAG5AgIAAAABugICAAAAAb0CQAAAAAG-AgEAAAABvwICAAAAAcACAgAAAAHBAoAAAAABAgAAABAAICMAALEFACADAAAAEAAgIwAAsQUAICQAALAFACABHAAAiQYAMBAEAADHAwAgDAAAzQMAIO8BAADLAwAw8AEAAA4AEPEBAADLAwAw8gEBAPUCACGYAgIA9gIAIbYCAgD2AgAhuQICAPYCACG6AgIA9gIAIb0CQACKAwAhvgIBAPUCACG_AgIAzAMAIcACAgD2AgAhwQIAAK4DACDYAgAAygMAIAIAAAAQACAcAACwBQAgAgAAAK4FACAcAACvBQAgDe8BAACtBQAw8AEAAK4FABDxAQAArQUAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAgDe8BAACtBQAw8AEAAK4FABDxAQAArQUAMPIBAQD1AgAhmAICAPYCACG2AgIA9gIAIbkCAgD2AgAhugICAPYCACG9AkAAigMAIb4CAQD1AgAhvwICAMwDACHAAgIA9gIAIcECAACuAwAgCLYCAgDbAwAhuQICANsDACG6AgIA2wMAIb0CQADrAwAhvgIBANoDACG_AgIAhgQAIcACAgDbAwAhwQKAAAAAAQkMAAD1BAAgtgICANsDACG5AgIA2wMAIboCAgDbAwAhvQJAAOsDACG-AgEA2gMAIb8CAgCGBAAhwAICANsDACHBAoAAAAABCQwAAIMFACC2AgIAAAABuQICAAAAAboCAgAAAAG9AkAAAAABvgIBAAAAAb8CAgAAAAHAAgIAAAABwQKAAAAAAQMjAACHBgAg3QIAAIgGACDjAgAATwAgBCMAAKYFADDdAgAApwUAMN8CAACpBQAg4wIAAKoFADAEIwAAmgUAMN0CAACbBQAw3wIAAJ0FACDjAgAAngUAMAQjAACOBQAw3QIAAI8FADDfAgAAkQUAIOMCAACSBQAwAAAAAAALIwAAwgUAMCQAAMcFADDdAgAAwwUAMN4CAADEBQAw3wIAAMUFACDgAgAAxgUAMOECAADGBQAw4gIAAMYFADDjAgAAxgUAMOQCAADIBQAw5QIAAMkFADAHIwAAvQUAICQAAMAFACDdAgAAvgUAIN4CAAC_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_QMAIPIBAQDaAwAh8wEAAPsDngIiigIBANoDACGPAkAA3AMAIZgCAgDbAwAhnAIBANoDACEHBAAA_wMAIPIBAQAAAAHzAQAAAJ4CAooCAQAAAAGPAkAAAAABmAICAAAAAZwCAQAAAAEJCAIAAAABDQAAiQQAIPIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGgAgAAAKACAqECAgAAAAGiAkAAAAABAgAAAAUAICMAAPUFACADAAAABQAgIwAA9QUAICQAAPQFACABHAAAgwYAMAIAAAAFACAcAAD0BQAgAgAAAN8EACAcAADzBQAgCAgCANsDACHyAQEA2gMAIY8CQADcAwAhmAICANsDACGeAgIA2wMAIaACAACFBKACIqECAgCGBAAhogJAAOsDACEJCAIA2wMAIQ0AAIcEACDyAQEA2gMAIY8CQADcAwAhmAICANsDACGeAgIA2wMAIaACAACFBKACIqECAgCGBAAhogJAAOsDACEJCAIAAAABDQAAiQQAIPIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGgAgAAAKACAqECAgAAAAGiAkAAAAABBCMAAO0FADDdAgAA7gUAMN8CAADwBQAg4wIAANsEADAEIwAA5AUAMN0CAADlBQAw3wIAAOcFACDjAgAAngUAMAQjAADbBQAw3QIAANwFADDfAgAA3gUAIOMCAACSBQAwAAAABg0AAP4FACAVAADNBAAgFgAA-QUAILsCAADkAwAgvAIAAOQDACC9AgAA5AMAIAQOAADNBAAgDwAAzQQAIBAAAM0EACARAADNBAAgBQQAAIAGACAMAACBBgAgvQIAAOQDACC_AgAA5AMAIMECAADkAwAgBgoAAPoFACALAAD7BQAgFgAA-QUAILECAADkAwAgzgIAAOQDACDSAgAA5AMAIAYHAADgAwAgCAAAggYAIAoAAPoFACALAAD7BQAgvQIAAOQDACDIAgAA5AMAIAAACAgCAAAAAfIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGgAgAAAKACAqECAgAAAAGiAkAAAAABBvIBAQAAAAHzAQAAAJ4CAooCAQAAAAGPAkAAAAABmAICAAAAAZwCAQAAAAEH8gEBAAAAAYoCAQAAAAGPAkAAAAABmAICAAAAAZkCAgAAAAGaAgEAAAABmwIBAAAAAQiYAgIAAAABvQJAAAAAAcICAQAAAAHDAgEAAAABxAICAAAAAcYCAAAAxgICxwJAAAAAAcgCAQAAAAEFBQAAzwUAIIoCAQAAAAHJAgIAAAABygICAAAAAcsCgAAAAAECAAAATwAgIwAAhwYAIAi2AgIAAAABuQICAAAAAboCAgAAAAG9AkAAAAABvgIBAAAAAb8CAgAAAAHAAgIAAAABwQKAAAAAAQXzAQAAAJ4CAooCAQAAAAGPAkAAAAABlwIBAAAAAZwCAQAAAAEGigIBAAAAAY8CQAAAAAGXAgEAAAABmQICAAAAAZoCAQAAAAGbAgEAAAABAwAAAFIAICMAAIcGACAkAACOBgAgBwAAAFIAIAUAALwFACAcAACOBgAgigIBANoDACHJAgIA2wMAIcoCAgDbAwAhywKAAAAAAQUFAAC8BQAgigIBANoDACHJAgIA2wMAIcoCAgDbAwAhywKAAAAAAQwHAACyBQAgCgAAtAUAIAsAALUFACDyAQEAAAABmAICAAAAAb0CQAAAAAHCAgEAAAABwwIBAAAAAcQCAgAAAAHGAgAAAMYCAscCQAAAAAHIAgEAAAABAgAAAAkAICMAAI8GACAHtgICAAAAAbgCAAAAuAICuQICAAAAAboCAgAAAAG7AkAAAAABvAJAAAAAAb0CQAAAAAEDAAAABwAgIwAAjwYAICQAAJQGACAOAAAABwAgBwAAigUAIAoAAIwFACALAACNBQAgHAAAlAYAIPIBAQDaAwAhmAICANsDACG9AkAA6wMAIcICAQDaAwAhwwIBANoDACHEAgIA2wMAIcYCAACJBcYCIscCQADcAwAhyAIBAPEDACEMBwAAigUAIAoAAIwFACALAACNBQAg8gEBANoDACGYAgIA2wMAIb0CQADrAwAhwgIBANoDACHDAgEA2gMAIcQCAgDbAwAhxgIAAIkFxgIixwJAANwDACHIAgEA8QMAIQsEAACCBQAg8gEBAAAAAZgCAgAAAAG2AgIAAAABuQICAAAAAboCAgAAAAG9AkAAAAABvgIBAAAAAb8CAgAAAAHAAgIAAAABwQKAAAAAAQIAAAAQACAjAACVBgAgDo8CQAAAAAGjAgIAAAABpAIBAAAAAaUCAQAAAAGmAgEAAAABpwIBAAAAAakCAAAAqQIDqgICAAAAAasCAgAAAAGsAgIAAAABrQICAAAAAa4CAgAAAAGvAoAAAAABsAIBAAAAAQWPAkAAAAABlwIBAAAAAaACAAAAoAICoQICAAAAAaICQAAAAAEDAAAADgAgIwAAlQYAICQAAJsGACANAAAADgAgBAAA9AQAIBwAAJsGACDyAQEA2gMAIZgCAgDbAwAhtgICANsDACG5AgIA2wMAIboCAgDbAwAhvQJAAOsDACG-AgEA2gMAIb8CAgCGBAAhwAICANsDACHBAoAAAAABCwQAAPQEACDyAQEA2gMAIZgCAgDbAwAhtgICANsDACG5AgIA2wMAIboCAgDbAwAhvQJAAOsDACG-AgEA2gMAIb8CAgCGBAAhwAICANsDACHBAoAAAAABEQgCAAAAAfIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGjAgIAAAABpQIBAAAAAaYCAQAAAAGnAgEAAAABqQIAAACpAgOqAgIAAAABqwICAAAAAawCAgAAAAGtAgIAAAABrgICAAAAAa8CgAAAAAGwAgEAAAABEQgCAAAAAfIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGjAgIAAAABpAIBAAAAAaYCAQAAAAGnAgEAAAABqQIAAACpAgOqAgIAAAABqwICAAAAAawCAgAAAAGtAgIAAAABrgICAAAAAa8CgAAAAAGwAgEAAAABEQgCAAAAAfIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGjAgIAAAABpAIBAAAAAaUCAQAAAAGnAgEAAAABqQIAAACpAgOqAgIAAAABqwICAAAAAawCAgAAAAGtAgIAAAABrgICAAAAAa8CgAAAAAGwAgEAAAABEQgCAAAAAfIBAQAAAAGPAkAAAAABmAICAAAAAZ4CAgAAAAGjAgIAAAABpAIBAAAAAaUCAQAAAAGmAgEAAAABqQIAAACpAgOqAgIAAAABqwICAAAAAawCAgAAAAGtAgIAAAABrgICAAAAAa8CgAAAAAGwAgEAAAABBg4AAMkEACAPAADKBAAgEAAAywQAIIoCAQAAAAGxAgEAAAABsgIBAAAAAQIAAACqAQAgIwAAoAYAIAYOAADJBAAgEAAAywQAIBEAAMwEACCKAgEAAAABsQIBAAAAAbICAQAAAAECAAAAqgEAICMAAKIGACAGDgAAyQQAIA8AAMoEACARAADMBAAgigIBAAAAAbECAQAAAAGyAgEAAAABAgAAAKoBACAjAACkBgAgBg8AAMoEACAQAADLBAAgEQAAzAQAIIoCAQAAAAGxAgEAAAABsgIBAAAAAQIAAACqAQAgIwAApgYAIAwIAgAAAAENAADsBAAgFgAA7gQAIPIBAQAAAAGYAgIAAAABtgICAAAAAbgCAAAAuAICuQICAAAAAboCAgAAAAG7AkAAAAABvAJAAAAAAb0CQAAAAAECAAAAHwAgIwAAqAYAIAMAAAAuACAjAACgBgAgJAAArAYAIAgAAAAuACAOAACeBAAgDwAAnwQAIBAAAKAEACAcAACsBgAgigIBANoDACGxAgEA2gMAIbICAQDaAwAhBg4AAJ4EACAPAACfBAAgEAAAoAQAIIoCAQDaAwAhsQIBANoDACGyAgEA2gMAIQMAAAAuACAjAACiBgAgJAAArwYAIAgAAAAuACAOAACeBAAgEAAAoAQAIBEAAKEEACAcAACvBgAgigIBANoDACGxAgEA2gMAIbICAQDaAwAhBg4AAJ4EACAQAACgBAAgEQAAoQQAIIoCAQDaAwAhsQIBANoDACGyAgEA2gMAIQMAAAAuACAjAACkBgAgJAAAsgYAIAgAAAAuACAOAACeBAAgDwAAnwQAIBEAAKEEACAcAACyBgAgigIBANoDACGxAgEA2gMAIbICAQDaAwAhBg4AAJ4EACAPAACfBAAgEQAAoQQAIIoCAQDaAwAhsQIBANoDACGyAgEA2gMAIQMAAAAuACAjAACmBgAgJAAAtQYAIAgAAAAuACAPAACfBAAgEAAAoAQAIBEAAKEEACAcAAC1BgAgigIBANoDACGxAgEA2gMAIbICAQDaAwAhBg8AAJ8EACAQAACgBAAgEQAAoQQAIIoCAQDaAwAhsQIBANoDACGyAgEA2gMAIQMAAAAdACAjAACoBgAgJAAAuAYAIA4AAAAdACAIAgDbAwAhDQAA1AQAIBYAANYEACAcAAC4BgAg8gEBANoDACGYAgIA2wMAIbYCAgDbAwAhuAIAANMEuAIiuQICANsDACG6AgIA2wMAIbsCQADrAwAhvAJAAOsDACG9AkAA6wMAIQwIAgDbAwAhDQAA1AQAIBYAANYEACDyAQEA2gMAIZgCAgDbAwAhtgICANsDACG4AgAA0wS4AiK5AgIA2wMAIboCAgDbAwAhuwJAAOsDACG8AkAA6wMAIb0CQADrAwAhDgoAAPcFACALAAD4BQAgigIBAAAAAY8CQAAAAAGxAgEAAAABzAIBAAAAAc0CAQAAAAHOAgEAAAAB0AIAAADQAgLRAiAAAAAB0gJAAAAAAdMCQAAAAAHUAiAAAAAB1QIEAAAAAQIAAAABACAjAAC5BgAgDAgCAAAAAQ0AAOwEACAVAADtBAAg8gEBAAAAAZgCAgAAAAG2AgIAAAABuAIAAAC4AgK5AgIAAAABugICAAAAAbsCQAAAAAG8AkAAAAABvQJAAAAAAQIAAAAfACAjAAC7BgAgAwAAADkAICMAALkGACAkAAC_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_b6sBDnCsAQ5xrgEOcq8BDnOwAQ50sgEOdbQBEna1AUB3twEOeLkBEnm6AUF6uwEOe7wBDny9ARJ9wAFCfsEBRn_CAQ2AAcMBDYEBxAENggHFAQ2DAcYBDYQByAENhQHKARKGAcsBR4cBzgENiAHQARKJAdEBSIoB0wENiwHUAQ2MAdUBEo0B2AFJjgHZAU-PAdoBApAB2wECkQHcAQKSAd0BApMB3gEClAHgAQKVAeIBEpYB4wFQlwHlAQKYAecBEpkB6AFRmgHpAQKbAeoBApwB6wESnQHuAVKeAe8BWJ8B8AEJoAHxAQmhAfIBCaIB8wEJowH0AQmkAfYBCaUB-AESpgH5AVmnAfsBCagB_QESqQH-AVqqAf8BCasBgAIJrAGBAhKtAYQCW64BhQJhrwGGAgqwAYcCCrEBiAIKsgGJAgqzAYoCCrQBjAIKtQGOAhK2AY8CYrcBkQIKuAGTAhK5AZQCY7oBlQIKuwGWAgq8AZcCEr0BmgJkvgGbAmq_AZ0Ca8ABngJrwQGhAmvCAaICa8MBowJrxAGlAmvFAacCEsYBqAJsxwGqAmvIAawCEskBrQJtygGuAmvLAa8Ca8wBsAISzQGzAm7OAbQCdM8BtgJ10AG3AnXRAboCddIBuwJ10wG8AnXUAb4CddUBwAIS1gHBAnbXAcMCddgBxQIS2QHGAnfaAccCddsByAJ13AHJAhLdAcwCeN4BzQJ83wHPAgfgAdACB-EB0gIH4gHTAgfjAdQCB-QB1gIH5QHYAhLmAdkCfecB2wIH6AHdAhLpAd4CfuoB3wIH6wHgAgfsAeECEu0B5AJ_7gHlAoUB"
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

/***/ "@clerk/backend"
/*!*********************************!*\
  !*** external "@clerk/backend" ***!
  \*********************************/
(module) {

module.exports = require("@clerk/backend");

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

/***/ },

/***/ "node:http"
/*!****************************!*\
  !*** external "node:http" ***!
  \****************************/
(module) {

module.exports = require("node:http");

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
/*!**************************************!*\
  !*** ./apps/api-gateway/src/main.ts ***!
  \**************************************/

Object.defineProperty(exports, "__esModule", ({ value: true }));
const core_1 = __webpack_require__(/*! @nestjs/core */ "@nestjs/core");
const app_module_1 = __webpack_require__(/*! ./app.module */ "./apps/api-gateway/src/app.module.ts");
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule);
    app.setGlobalPrefix('api');
    app.enableCors({
        origin: process.env.CLIENT_URL,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
    });
    app.enableShutdownHooks();
    await app.listen(Number(process.env.PORT ?? process.env.API_GATEWAY_PORT ?? 4000), '0.0.0.0');
}
bootstrap();

})();

/******/ })()
;
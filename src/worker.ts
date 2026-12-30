import {usage,pressure} from "./usage.ts";
import {tokenHash} from "./identity/crypto.ts";
import {offlineAccess} from "./identity/offline.ts";
import {feesRoute} from "./professional-fees.ts";
import {familyMembersRoute} from "./identity/family-members.ts";
import {invoiceConnectorRoute,type InvoiceConnectorEnvironment} from "./integrations/invoice-connector.ts";
import {fiscalFilingsRoute} from "./fiscal-filings.ts";
import {fiscalProfileRoute} from "./fiscal-profile.ts";
import {invoiceMatchesRoute} from "./integrations/invoice-matches.ts";
import { deviceDelegationRoute } from "./identity/device-delegation.ts";
import {accountStatementRoute} from "./account-statement.ts";
import {invoicePortfolioRoute} from "./integrations/invoice-portfolio.ts";
import {fiscalWorkpaperRoute} from "./fiscal-workpaper.ts";
import {financeEventRoute} from "./finance-events.ts";
import { invoiceInboxRoute } from "./integrations/invoice-inbox.ts";
import {trialBalanceRoute} from "./trial-balance.ts";
import { telegramPermissionRoute } from "./integrations/telegram-permissions.ts";
import { telegramLinkRoute, type TelegramLinkConfiguration } from "./integrations/telegram-link.ts";
import { financeContractsRoute } from "./finance-contracts.ts";
import { familyRoute } from "./families.ts";
import { inventoryRoute } from "./inventory.ts";
import { outlookRoute } from "./outlook.ts";
import { obligationsRoute } from "./obligations.ts";
import { plansRoute } from "./plans.ts";
import { budgetRoute } from "./budgets.ts";
import { agendaRoute } from "./agenda.ts";
import { cashNotebookRoute } from "./cash-notebook.ts";
import { cashCutReportRoute } from "./cash-cut-report.ts";
import { consolidationRoute } from "./consolidation.ts";
import { receptionRoute } from "./reception.ts";
import { cashClosuresRoute } from "./cash-closures.ts";
import { cashActivityRoute } from "./cash-activity.ts";
import type { PasswordExecutorBinding } from "./identity/password-executor.ts";
export { PasswordExecutor } from "./identity/password-executor.ts";
import { deviceManagement } from "./identity/device-management.ts";
import { catalogRoute } from "./catalog.ts";
import { supervisorsRoute } from "./supervisors.ts";
import { cashiersRoute } from "./cashiers.ts";
import { categoryTemplatesRoute } from "./category-templates.ts";
import { bookLegalEntityHistoryRoute, legalEntitiesRoute } from "./legal-entities.ts";
import { platformInvitationsRoute } from "./identity/platform-invitations.ts";
import { invitationsRoute } from "./identity/invitations.ts";
import { journalRoute, journalPath } from "./journal-routes.ts";
import { historicalImportsRoute } from "./historical-imports.ts";
import { ledgerOperationsRoute } from "./ledger-operations.ts";
import { booksRoute } from "./books.ts";
import { InputError } from "./http.ts";
import { diagnosticEvent } from "./diagnostics.ts";
import type { Database } from "./database.ts";
import { authenticatedSessionHash, identityRoute } from "./identity/routes.ts";

interface Environment extends TelegramLinkConfiguration,InvoiceConnectorEnvironment {
  APP_VERSION?: string;
  CF_ANALYTICS?:string;
  FINANCE_EVENTS_ENABLED?: string;
  FINANCE_EVENTS_READ_ONLY?: string;
  FINANCE_EVENTS_FAMILY?: string;
  DB?: Database;
  PLATFORM_ADMIN_ID?: string;
  PLATFORM_INVITATION_EPOCH?: string;
  TOTP_KEY?: string;
  PASSWORD_EXECUTOR?: PasswordExecutorBinding;
}

export default {
  async fetch(request: Request, env: Environment, ctx?:{waitUntil(p:Promise<unknown>):void}): Promise<Response> {
    const startedAt = Date.now();
    const requestId = crypto.randomUUID();
    const path = new URL(request.url).pathname;
    const version = env.APP_VERSION ?? "unknown";
    const headers = {
      "cache-control": "no-store",
      "x-request-id": requestId,
      "x-finansas-version": /^[a-f0-9]{40}$/i.test(version) ? version : "unknown",
    };

    if (path === "/api/v1/health" && request.method === "GET") {
      try {
        if (!env.DB) throw new Error("D1 binding is unavailable");
        const probe = await env.DB.prepare("SELECT 1 AS ready").first<{ ready: number }>();
        if (probe?.ready !== 1) throw new Error("D1 probe returned no result");
        return Response.json({ status: "ok", version, dependencies: { d1: "ok" } }, { headers });
      } catch {
        console.error(JSON.stringify(diagnosticEvent({ code: "HEALTH_D1_UNAVAILABLE", requestId, version,
          method: request.method, url: request.url, durationMs: Date.now() - startedAt })));
        return Response.json({ status: "degraded", version, dependencies: { d1: "unavailable" }, requestId },
          { status: 503, headers });
      }
    }

    if (path === "/api/v1/health") {
      return Response.json({ code: "METHOD_NOT_ALLOWED", requestId }, {
        status: 405, headers: { ...headers, allow: "GET" },
      });
    }

    if (env.DB) {
      try {
        const expectedSession=request.headers.get("x-finansas-session-view");
        if(expectedSession!==null){
          const session=await authenticatedSessionHash(request);
          if(!session||expectedSession!==await tokenHash("view:session:"+session))
            return Response.json({code:"SESSION_CHANGED",requestId},{status:401,headers});
        }
        if(path==="/api/v1/offline" || request.headers.has("x-finansas-offline")){
          const identity=await offlineAccess(request,env.DB,env.PLATFORM_ADMIN_ID);
          if(!identity)return Response.json({code:"TRUST_REQUIRED",requestId},{status:403,headers});
          if(path==="/api/v1/offline" && request.method==="GET")return Response.json(identity,{headers});
          if(request.headers.get("x-finansas-offline")!==identity.binding)
            return Response.json({code:"DEVICE_CHANGED",requestId},{status:403,headers});
        }
        if (request.method==="GET" && (path.endsWith("/summary") || path.endsWith("/report")) && journalPath.test(path)) {
          const journal = await journalRoute(request, env.DB, new Headers(headers));
          if (journal) return journal;
        }
        if (path.endsWith("/invoice-deliveries") || path==="/api/v1/integrations/invoices/v1") {
          const result=await invoiceConnectorRoute(request,env.DB,new Headers(headers),env);
          if (result) return result;
        }
        if (path.endsWith("/telegram") && env.TELEGRAM_ENABLED==="true") {
          const permission=await telegramPermissionRoute(request,env.DB,new Headers(headers));
          if (permission) return permission;
        }
        if (path.startsWith("/api/v1/telegram/")) {
          const telegram = await telegramLinkRoute(request, env.DB, new Headers(headers), env);
          if (telegram) return telegram;
        }
        if (path.endsWith("/fiscal-filings")) {
          const result=await fiscalFilingsRoute(request,env.DB,new Headers(headers));
          if (result) return result;
        }
        if (path.endsWith("/fiscal-profile")) {
          const result=await fiscalProfileRoute(request,env.DB,new Headers(headers));
          if (result) return result;
        }
        if (path.endsWith("/fiscal-workpaper")) {
          const paper=await fiscalWorkpaperRoute(request,env.DB,new Headers(headers));
          if (paper) return paper;
        }
        if (path.endsWith("/statement")) {
          const statement=await accountStatementRoute(request,env.DB,new Headers(headers));
          if (statement) return statement;
        }
        if (path.endsWith("/trial-balance")) {
          const trial = await trialBalanceRoute(request,env.DB,new Headers(headers));
          if (trial) return trial;
        }
        if (path.endsWith("/invoice-matches")) {
          const result=await invoiceMatchesRoute(request,env.DB,new Headers(headers));
          if (result) return result;
        }
        if (path.endsWith("/invoice-portfolio")) {
          const portfolio=await invoicePortfolioRoute(request,env.DB,new Headers(headers));
          if (portfolio) return portfolio;
        }
        if (path.includes("/invoice-inbox")) {
          const inbox=await invoiceInboxRoute(request,env.DB,new Headers(headers));
          if (inbox) return inbox;
        }
        if (path.endsWith("/cash-notebook")) {
          const notebook = await cashNotebookRoute(request, env.DB, new Headers(headers));
          if (notebook) return notebook;
        }
        if (path.endsWith("/cash-cut-report")) {
          const report = await cashCutReportRoute(request, env.DB, new Headers(headers));
          if (report) return report;
        }
        if (path.endsWith("/outlook")) {
          const outlook = await outlookRoute(request, env.DB, new Headers(headers));
          if (outlook) return outlook;
        }
        if (path.includes("/finance/contracts")) {
          const family=new URL(request.url).searchParams.get("familyId");
          const withinPilot=env.FINANCE_EVENTS_FAMILY===undefined ||
            (!!env.FINANCE_EVENTS_FAMILY && family===env.FINANCE_EVENTS_FAMILY);
          const readOnly=env.FINANCE_EVENTS_READ_ONLY==="true";
          const readable=withinPilot && (env.FINANCE_EVENTS_ENABLED==="true" || readOnly);
          if (readable && (!readOnly || request.method==="GET") && path.endsWith("/events")) {
            const event=await financeEventRoute(request,env.DB,new Headers(headers));
            if(event) return event;
          }
          const contracts = await financeContractsRoute(request, env.DB, new Headers(headers), readable, readOnly);
          if (contracts) return contracts;
        }
        if (path.includes("/obligations")) {
          const obligations = await obligationsRoute(request, env.DB, new Headers(headers));
          if (obligations) return obligations;
        }
        if (path.endsWith("/plans")) {
          const plans = await plansRoute(request, env.DB, new Headers(headers));
          if (plans) return plans;
        }
        if (path.endsWith("/fees")) {
          const fees=await feesRoute(request,env.DB,new Headers(headers));
          if (fees) return fees;
        }
        if (path.endsWith("/budgets")) {
          const budget = await budgetRoute(request, env.DB, new Headers(headers));
          if (budget) return budget;
        }
        const response = await identityRoute(request, { DB: env.DB, PLATFORM_ADMIN_ID:env.PLATFORM_ADMIN_ID, PLATFORM_INVITATION_EPOCH:env.PLATFORM_INVITATION_EPOCH, TOTP_KEY: env.TOTP_KEY, PASSWORD_EXECUTOR: env.PASSWORD_EXECUTOR }, new Headers(headers));
        if (response) return response;
        if (path === "/api/v1/device-delegations") return (await deviceDelegationRoute(request, { DB: env.DB, TOTP_KEY: env.TOTP_KEY }, new Headers(headers)))!;
        const device = await deviceManagement(request, env.DB, new Headers(headers));
        if (device) return device;
        if (path.startsWith("/api/v1/platform/invitations")) {
          const result = await platformInvitationsRoute(request, { CF_ANALYTICS:env.CF_ANALYTICS, DB: env.DB, TOTP_KEY: env.TOTP_KEY, PASSWORD_EXECUTOR: env.PASSWORD_EXECUTOR, PLATFORM_ADMIN_ID: env.PLATFORM_ADMIN_ID, PLATFORM_INVITATION_EPOCH: env.PLATFORM_INVITATION_EPOCH }, new Headers(headers));
          if (result) return result;
        }
        const invitation = await invitationsRoute(request, { DB: env.DB, TOTP_KEY: env.TOTP_KEY, PASSWORD_EXECUTOR: env.PASSWORD_EXECUTOR }, new Headers(headers));
        if (invitation) return invitation;
        const legalEntities = await legalEntitiesRoute(request, env.DB, new Headers(headers));
        if (legalEntities) return legalEntities;
        if (path.endsWith("/members")) {
          const members = await familyMembersRoute(request, { DB: env.DB, TOTP_KEY: env.TOTP_KEY }, new Headers(headers));
          if (members) return members;
        }
        if (path==="/api/v1/families") return (await familyRoute(request,env.DB,new Headers(headers),!!env.PLATFORM_ADMIN_ID))!;
        const books = await booksRoute(request, env.DB, new Headers(headers));
        if (books) {
          if(env.PLATFORM_ADMIN_ID && books.ok)books.headers.set("x-finansas-family-invitation","required");
          return books;
        }
        const legalEntityHistory = await bookLegalEntityHistoryRoute(request, env.DB, new Headers(headers));
        if (legalEntityHistory) return legalEntityHistory;
        const templates = await categoryTemplatesRoute(request, env.DB, new Headers(headers));
        if (templates) return templates;
        if (path.includes("/inventory")) {
          const inventory = await inventoryRoute(request, env.DB, new Headers(headers));
          if (inventory) return inventory;
        }
        const agenda = await agendaRoute(request, env.DB, new Headers(headers));
        if (agenda) return agenda;
        const catalog = await catalogRoute(request, env.DB, new Headers(headers));
        if (catalog) return catalog;
        const historicalImports = await historicalImportsRoute(request, env.DB, new Headers(headers));
        if (historicalImports) return historicalImports;
        const consolidated = await consolidationRoute(request, env.DB, new Headers(headers));
        if (consolidated) return consolidated;
        const journal = await journalRoute(request, env.DB, new Headers(headers));
        if(journal?.ok&&path.endsWith("/sync")&&env.CF_ANALYTICS){
          const level=pressure();
          if(level!==undefined)journal.headers.set("x-finansas-pressure",String(level));
          ctx?.waitUntil(usage(env.CF_ANALYTICS));
        }
        if (journal) return journal;
        const ledgerOperations = await ledgerOperationsRoute(request, env.DB, new Headers(headers));
        if (ledgerOperations) return ledgerOperations;
        const activity = await cashActivityRoute(request, env.DB, new Headers(headers));
        if (activity) return activity;
        const reception = await receptionRoute(request, env.DB, new Headers(headers));
        if (reception) return reception;
        const closure = await cashClosuresRoute(request, env.DB, new Headers(headers));
        if (closure) return closure;
        const supervision = await supervisorsRoute(request,env.DB,new Headers(headers));
        if (supervision) return supervision;
        const cashiers = await cashiersRoute(request, env.DB, new Headers(headers));
        if (cashiers) return cashiers;
      } catch (error) {
        if (error instanceof InputError) return Response.json({ code: error.code, requestId }, { status: error.status, headers });
        if (error instanceof Error && error.name === "NotSupportedError" &&
            /pbkdf2 failed: iteration counts above/i.test(error.message)) {
          console.error(JSON.stringify(diagnosticEvent({ code: "PASSWORD_RUNTIME_UNSUPPORTED", requestId, version,
            method: request.method, url: request.url, durationMs: Date.now() - startedAt })));
          return Response.json({ code: "PASSWORD_RUNTIME_UNSUPPORTED", requestId }, { status: 503, headers });
        }
        console.error(JSON.stringify(diagnosticEvent({ code: "INTERNAL_ERROR", requestId, version,
          method: request.method, url: request.url, durationMs: Date.now() - startedAt })));
        return Response.json({ code: "INTERNAL_ERROR", requestId }, { status: 500, headers });
      }
    }
    return Response.json({ code: "NOT_FOUND", requestId }, { status: 404, headers });
  },
};

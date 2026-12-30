import {createDeviceList} from "./device-list.js";
import {createDelegation} from "./device-delegation.js";
import {createFiscalPanel} from "./fiscal-workpaper.js";
import { apiFetch as fetch } from "./diagnostic-log.js";
import { currencyCatalog, localizedCurrencyName } from "./currency-catalog.js";

const translations = {
  es: {
    "manage-title": "Administrar espacio", "project-name-label": "Nuevo proyecto en la familia activa",
    "project-currency-label": "Moneda del proyecto (ISO 4217)", projectCurrencyHelp: "Elige la moneda que usarán todos los usuarios del proyecto. La moneda queda fija al crear el proyecto.",
    unsupportedCurrency: "moneda heredada; selecciona una moneda ISO válida para crear proyectos nuevos",
    "project-create-button": "Crear proyecto",
    "archived-projects-title": "Proyectos archivados",
    "archived-projects-help": "Al reactivar un proyecto se recuperan su historial y los accesos de caja que sigan vigentes.",
    "archived-projects-more": "Ver más proyectos",
    archivedProjectsLoading: "Consultando proyectos archivados…", archivedProjectsEmpty: "No hay proyectos archivados.",
    archivedProjectRestore: "Reactivar proyecto", archivedProjectConfirm: "¿Reactivar este proyecto y sus accesos vigentes?",
    "project-rename-label": "Nombre del proyecto activo", "project-rename-button": "Guardar nombre",
    "project-create-entity-label": "Titular jurídico (opcional)", "project-entity-label": "Titular jurídico",
    "project-entity-reason-label": "Motivo si cambia el titular",
    "project-entity-history-title": "Historial del titular del proyecto", "project-entity-history-more": "Ver movimientos anteriores",
    projectHistoryLoading: "Cargando historial…", projectHistoryEmpty: "Este proyecto todavía no tiene cambios de titular.", projectHistoryError: "No se pudo cargar el historial.",
    entityAssigned: "Titular asignado", entityChanged: "Titular cambiado", entityRemoved: "Titular desvinculado",
    "legal-entity-title": "Titulares jurídicos", legalEntityHelp: "Registra país e identificación tributaria. El código de país y el RUC aún no se verifican con catálogos oficiales. Los cambios quedan en el historial; después de movimientos, país e identificación quedan protegidos.",
    "legal-name-label": "Nombre del titular", "legal-country-label": "País (código de 2 letras)",
    "legal-tax-id-label": "RUC o identificación tributaria (opcional)", "legal-create-button": "Añadir titular",
    legalNoEntity: "Sin titular asociado", legalLoading: "Cargando titulares…", legalEmpty: "Todavía no hay titulares registrados.",
    legalName: "Nombre del titular", legalCountry: "País", legalTaxId: "RUC / identificación", legalReason: "Motivo del cambio",
    legalHistory: "Historial", legalHistoryLoading: "Cargando historial…", legalHistoryEmpty: "Sin cambios registrados.", legalCreated: "Creado", legalUpdated: "Modificado", legalBaseline: "Registro anterior", legalArchivedChange: "Archivado", legalRestoredChange: "Reactivado", legalArchive: "Archivar", legalRestore: "Reactivar", legalArchived: "Archivado",
    legalUnknownActor: "Usuario no disponible", legalConflict: "Ya existe un titular con ese país e identificación.",
    legalHistoryLocked: "El país o la identificación no se pueden cambiar después de registrar movimientos; crea otro titular.",
    projectHistoryLocked: "No se puede cambiar el titular de un proyecto con movimientos; crea otro proyecto para ese titular.",
    changeReasonRequired: "Escribe un motivo de al menos 3 caracteres para cambiar el titular.",
    legalError: "No se pudieron cargar o guardar los titulares.",
    "category-template-title": "Sugerencias de rubros",
    "category-template-help": "Marca solo los que necesitas. Son opcionales; no reemplazan tus rubros. Puedes editarlos o archivarlos después.",
    "category-template-apply-button": "Añadir seleccionados",
    templateLoading: "Cargando sugerencias…", templateLoadError: "No se pudieron cargar las sugerencias.",
    templateSaved: "Rubros disponibles. Puedes cambiar sus nombres en Editar cuentas y rubros.",
    templateError: "No se pudieron añadir los rubros seleccionados.", templateIncluded: "Ya está en este espacio", templateArchived: "Archivado; puedes reactivarlo en Editar cuentas y rubros.",
    "account-name-label": "Nombre de cuenta o rubro", "account-kind-label": "Tipo",
    "authenticator-help": "¿Perdiste tu autenticador? Desde la pantalla de ingreso elige Recuperar acceso. Necesitas tu usuario, un código de respaldo y una contraseña nueva. Escanea el QR privado con el teléfono nuevo o introduce la clave manual. Confirma los seis dígitos y guarda los ocho códigos nuevos.",
    "account-create-button": "Crear cuenta o rubro", "devices-title": "Dispositivos de confianza",
    "catalog-title": "Editar cuentas y rubros", catalogHelp: "Renombrar conserva el historial. Archivar impide nuevos registros; puedes reactivar el rubro después.",
    homeName:"Nombre del hogar activo",removeCategory:"Eliminar",removeHint:"Solo el titular puede eliminar rubros sin uso. Antes, sincroniza los registros pendientes de todos tus dispositivos.",
    removeConfirm:"¿Eliminar definitivamente este rubro? No podrás recuperarlo. Si tienes registros sin sincronizar, cancela primero.",
    removeBlocked:"El rubro ha cambiado o tiene registros, permisos o dependencias. Actualiza la lista. Si ya se utilizó, puedes archivarlo.",
    removedCategory:"Rubro eliminado.",discardEdit:"Guarda o descarta el cambio de nombre antes de eliminar.",
    catalogName: "Nombre de cuenta o rubro", catalogSave: "Guardar", catalogArchive: "Archivar", catalogRestore: "Reactivar",
    catalogLoading: "Cargando catálogo…", catalogEmpty: "Todavía no hay cuentas ni rubros.", catalogLimit: "El catálogo excede 1.000 elementos.", catalogError: "No se pudo cargar el catálogo.",
    cash: "Cuenta de dinero (banco o efectivo)", income: "Rubro de ingreso", expense: "Rubro de egreso",
    "family-devices-title": "Dispositivos de la familia y del equipo", "device-recovery-user": "Usuario que necesita recuperar el acceso",
    "device-recovery-button": "Generar enlace de reemplazo", "device-recovery-label": "Copia el enlace de un solo uso",
    receptionAccount:"La cuenta está en Recepción. Al terminar la jornada, quítala de Configurar recepción antes de archivarla.",
    pendingVisit:"Queda una atención ya pagada. Revisa las reprogramaciones antes de archivar esta caja o rubro.",
    pendingChange:"Esta caja aún debe cambio. Consulta Registros → Atenciones → Cambio por devolver antes de archivarla.",
    saved: "Cambios guardados.", failed: "No se pudo completar la operación.",
  },
  en: {
    "manage-title": "Manage workspace", "project-name-label": "New project in the active family",
    "project-currency-label": "Project currency (ISO 4217)", projectCurrencyHelp: "Choose the currency everyone in this project will use. The currency is fixed once you create the project.",
    unsupportedCurrency: "legacy currency; select a valid ISO currency for new projects",
    "project-create-button": "Create project",
    "archived-projects-title": "Archived projects",
    "archived-projects-help": "Restoring a project brings back its history and any cash access that is still active.",
    "archived-projects-more": "Show more projects",
    archivedProjectsLoading: "Loading archived projects…", archivedProjectsEmpty: "There are no archived projects.",
    archivedProjectRestore: "Restore project", archivedProjectConfirm: "Restore this project and its active cash access?",
    "project-rename-label": "Active project name", "project-rename-button": "Save name",
    "project-create-entity-label": "Legal entity (optional)", "project-entity-label": "Legal entity",
    "project-entity-reason-label": "Reason if the legal entity changes",
    "project-entity-history-title": "Project legal entity history", "project-entity-history-more": "Show earlier changes",
    projectHistoryLoading: "Loading history…", projectHistoryEmpty: "This project has no legal entity changes yet.", projectHistoryError: "Could not load history.",
    entityAssigned: "Legal entity assigned", entityChanged: "Legal entity changed", entityRemoved: "Legal entity removed",
    "legal-entity-title": "Legal entities", legalEntityHelp: "Record the country and tax identifier. The country code and tax ID are not checked against official registries yet. Changes are kept in history; after transactions, country and identifier are protected.",
    "legal-name-label": "Entity name", "legal-country-label": "Country (2-letter code)",
    "legal-tax-id-label": "Tax identifier (optional)", "legal-create-button": "Add legal entity",
    legalNoEntity: "No legal entity", legalLoading: "Loading legal entities…", legalEmpty: "No legal entities have been added.",
    legalName: "Entity name", legalCountry: "Country", legalTaxId: "Tax identifier", legalReason: "Reason for change",
    legalHistory: "History", legalHistoryLoading: "Loading history…", legalHistoryEmpty: "No changes recorded.", legalCreated: "Created", legalUpdated: "Updated", legalBaseline: "Preexisting record", legalArchivedChange: "Archived", legalRestoredChange: "Restored", legalArchive: "Archive", legalRestore: "Restore", legalArchived: "Archived",
    legalUnknownActor: "User unavailable", legalConflict: "A legal entity with that country and identifier already exists.",
    legalHistoryLocked: "Country or identifier cannot change after transactions; create another legal entity.",
    projectHistoryLocked: "A project with transactions cannot change legal entity; create another project for that entity.",
    changeReasonRequired: "Enter a reason of at least 3 characters to change the legal entity.",
    legalError: "Could not load or save legal entities.",
    "category-template-title": "Suggested categories",
    "category-template-help": "Select only what you need. Suggestions are optional and never replace your categories. You can rename or archive them later.",
    "category-template-apply-button": "Add selected categories",
    templateLoading: "Loading suggestions…", templateLoadError: "Could not load category suggestions.",
    templateSaved: "Categories are available. Rename them under Edit accounts and categories.",
    templateError: "Could not add the selected categories.", templateIncluded: "Already in this workspace", templateArchived: "Archived; restore it under Edit accounts and categories.",
    "account-name-label": "Account or category name", "account-kind-label": "Type",
    "authenticator-help": "Lost your authenticator? Choose Recover access on the sign-in screen. Enter your username, a backup code and a new password. Scan the private QR code on your new phone or type the setup key. Confirm the six digits and save your eight new codes.",
    "account-create-button": "Create account or category", "devices-title": "Trusted devices",
    "catalog-title": "Edit accounts and categories", catalogHelp: "Renaming preserves history. Archiving prevents new entries; you can restore it later.",
    homeName:"Active household name",removeCategory:"Delete",removeHint:"Only the owner can delete unused categories. Sync pending entries on all devices first.",
    removeConfirm:"Permanently delete this category? You cannot undo this. Cancel if there are unsynced entries.",
    removeBlocked:"The category changed or has records, permissions or dependencies. Refresh the list. You can archive a used category.",
    removedCategory:"Category deleted.",discardEdit:"Save or discard the name change before deleting.",
    catalogName: "Account or category name", catalogSave: "Save", catalogArchive: "Archive", catalogRestore: "Restore",
    catalogLoading: "Loading catalog…", catalogEmpty: "There are no accounts or categories yet.", catalogLimit: "The catalog exceeds 1,000 items.", catalogError: "Could not load the catalog.",
    cash: "Money account (bank or cash)", income: "Income category", expense: "Expense category",
    "family-devices-title": "Family and team devices", "device-recovery-user": "Username needing access recovery",
    "device-recovery-button": "Generate replacement link", "device-recovery-label": "Copy the one-time link",
    receptionAccount:"This account belongs to Reception. After closing the day, remove it from the configuration before archiving.",
    pendingVisit:"A prepaid service is still pending. Check rescheduled visits before archiving this account or category.",
    pendingChange:"This account still owes change. Check Records → Visits → Change owed before archiving.",
    saved: "Changes saved.", failed: "Could not complete the request.",
  },
};

export function createManagement({ locale, refresh }) {
  const panel = document.querySelector("#manage-panel");
  const create = document.querySelector("#project-create");
  const rename = document.querySelector("#project-rename");
  const archivedPanel = document.querySelector("#archived-projects");
  const archivedList = document.querySelector("#archived-projects-list");
  const archivedStatus = document.querySelector("#archived-projects-status");
  const archivedMore = document.querySelector("#archived-projects-more");
  let archivedBooks = [];
  let archivedCursor;
  let archivedMessage;
  let archivedBusy = false;
  const account = document.querySelector("#account-create");
  const legalCreate = document.querySelector("#legal-entity-create");
  const legalList = document.querySelector("#legal-entity-list");
  const fiscalPanel = createFiscalPanel(api);
  const legalStatus = document.querySelector("#legal-entity-status");
  const createEntitySelect = document.querySelector("#project-create-entity");
  const projectEntitySelect = document.querySelector("#project-entity");
  const projectEntityHistory = document.querySelector("#project-entity-history");
  const projectEntityHistoryList = document.querySelector("#project-entity-history-list");
  const projectEntityHistoryStatus = document.querySelector("#project-entity-history-status");
  const projectEntityHistoryMore = document.querySelector("#project-entity-history-more");
  const catalogPanel = document.querySelector("#catalog-panel");
  const catalogList = document.querySelector("#catalog-list");
  const catalogStatus = document.querySelector("#catalog-status");
  const templatePanel = document.querySelector("#category-template-panel");
  const templateList = document.querySelector("#category-template-list");
  const templateStatus = document.querySelector("#category-template-status");
  const templateApply = document.querySelector("#category-template-apply-button");
  const devices = document.querySelector("#devices-panel");
  const ownDevices=createDeviceList(api,locale,true);
  const familyDevices = document.querySelector("#family-devices");
  const supervisedDevices=createDeviceList(api,locale,false);
  const familyStatus = document.querySelector("#family-device-status");
  const recoveryForm = document.querySelector("#device-recovery-form");
  const recoveryRow = document.querySelector("#device-recovery-row");
  const recoveryLink = document.querySelector("#device-recovery-link");
  const delegation = createDelegation(api, locale, recoveryForm);
  let deviceEpoch = 0;
  let selected;
  let message;
  let catalog = [];
  let catalogPending = false;
  let catalogMessage;
  let categoryTemplates = [];
  let templatePending = false;
  let templateApplying = false;
  let templateMessage;
  let templateSelection = new Set();
  let templateLocale;
  let legalEntities = [];
  let legalPending = false;
  let legalMessage;
  let projectEntityEvents = [];
  let projectEntityCursor;
  let projectEntityLoading = false;
  let projectEntityError = false;
  let projectEntityLoaded = false;
  let currencyLocale;

  async function api(path, method, data) {
    const response = await fetch("/api/v1/" + path, {
      method,
      ...(data ? { headers: { "content-type": "application/json" }, body: JSON.stringify(data) } : {}),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.code ?? "failed");
    }
    return response.json();
  }

  function render() {
    const currentLocale = locale();
    delegation.render();
    fiscalPanel(selected,legalEntities,currentLocale);
    const words = translations[currentLocale];
    if (currencyLocale !== currentLocale) {
      const currencySelect = create.elements.currency;
      const chosen = currencySelect.value || selected?.currency || "USD";
      const supported = currencyCatalog.some(currency => currency.code === chosen);
      const options = currencyCatalog.map(currency => new Option(currency.code + " — " +
        localizedCurrencyName(currency.code, currentLocale), currency.code));
      if (!supported && chosen) options.unshift(new Option(chosen + " — " + words.unsupportedCurrency, chosen));
      currencySelect.replaceChildren(...options);
      currencySelect.value = chosen;
      currencyLocale = currentLocale;
    }
    for (const [id, text] of Object.entries(words)) {
      const element = document.getElementById(id);
      if (element) element.textContent = text;
    }
    if (selected?.kind==="household")document.querySelector("#project-rename-label").textContent=words.homeName;
    document.querySelector("#catalog-help").textContent = words.catalogHelp+(selected?.role==="owner"?" "+words.removeHint:"");
    document.querySelector("#project-currency-help").textContent = words.projectCurrencyHelp;
    document.querySelector("#legal-entity-help").textContent = words.legalEntityHelp;
    for (const option of account.elements.kind.options) option.textContent = words[option.value];
    document.querySelector("#manage-status").textContent = message ? words[message] : "";
    if (archivedPanel.open) renderArchivedProjects(words);
    catalogStatus.textContent = catalogPending ? words.catalogLoading : catalogMessage ? words[catalogMessage] : catalog.length ? "" : words.catalogEmpty;
    templateStatus.textContent = templatePending ? words.templateLoading : templateMessage ? words[templateMessage] : "";
    templateList.replaceChildren(...categoryTemplates.map(template => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      label.className = "template-row";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = template.key;
      checkbox.checked = templateSelection.has(template.key);
      checkbox.disabled = template.included || templateApplying;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) templateSelection.add(template.key);
        else templateSelection.delete(template.key);
        templateApply.disabled = templateApplying || !templateSelection.size;
      });
      const name = document.createElement("span");
      name.textContent = template.name + " · " + words[template.kind];
      label.append(checkbox, name);
      if (template.included) {
        const state = document.createElement("small");
        state.textContent = template.archivedAt ? words.templateArchived : words.templateIncluded;
        label.append(state);
      }
      item.append(label);
      return item;
    }));
    templateApply.disabled = templatePending || templateApplying || !templateSelection.size;
    catalogList.replaceChildren(...catalog.map(entry => {
      const item = document.createElement("li");
      item.className = "catalog-row";
      const label = document.createElement("label");
      const name = document.createElement("input");
      name.value = entry.name;
      name.required = true;
      name.maxLength = 120;
      name.setAttribute("aria-label", words.catalogName + " (" + words[entry.kind] + "): " + entry.name);
      label.append(words[entry.kind] + " · ", name);
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = words.catalogSave;
      save.addEventListener("click", async () => {
        if (!selected || !name.reportValidity()) return;
        const book = selected;
        save.disabled = true;
        try {
          await api(path(book) + "/accounts/" + encodeURIComponent(entry.id) + scope(book), "PATCH", { name: name.value });
          if (book !== selected) return;
          await refresh(book);
          message = "saved";
        } catch {
          if (book === selected) message = "failed";
        } finally {
          save.disabled = false;
          render();
        }
      });
      const archive = document.createElement("button");
      archive.type = "button";
      archive.textContent = entry.archivedAt ? words.catalogRestore : words.catalogArchive;
      archive.addEventListener("click", async () => {
        if (!selected) return;
        const book = selected;
        archive.disabled = true;
        try {
          await api(path(book) + "/accounts/" + encodeURIComponent(entry.id) + scope(book), "PATCH", { archived: !entry.archivedAt });
          if (book !== selected) return;
          await refresh(book);
          message = "saved";
        } catch (error) {
          if (book === selected) message = error.message==="VISIT_PENDING" ? "pendingVisit" : error.message==="CHANGE_STILL_OWED" ? "pendingChange" : error.message==="RECEPTION_ACCOUNT"?"receptionAccount":"failed";
        } finally {
          archive.disabled = false;
          render();
        }
      });
      if (entry.archivedAt) item.classList.add("is-archived");
      item.append(label, save, archive);
      if(selected?.role==="owner" && ["expense","income"].includes(entry.kind)){
        const book=selected;
        const remove=document.createElement("button");
        remove.type="button";
        remove.className="secondary";
        remove.textContent=words.removeCategory;
        remove.setAttribute("aria-label",words.removeCategory+" · "+entry.name);
        remove.addEventListener("click",async()=>{
          if(book!==selected)return;
          if(name.value!==entry.name){name.setCustomValidity(words.discardEdit);name.reportValidity();name.setCustomValidity("");return;}
          if(!window.confirm(words.removeConfirm+"\n"+book.name+" · "+words[entry.kind]+" · "+entry.name))return;
          remove.disabled=true;
          try{
            await api(path(book)+"/accounts/"+encodeURIComponent(entry.id)+scope(book),"DELETE",
              {name:entry.name,archivedAt:entry.archivedAt??null});
            if(book!==selected)return;
            await refresh(book);
            if(selected?.familyId!==book.familyId || selected?.id!==book.id)return;
            message="removedCategory";
            panel.open=catalogPanel.open=true;
            render();
            catalogPanel.querySelector("summary").focus();
          }catch(error){
            if(book!==selected)return;
            remove.disabled=false;
            catalogMessage=error.message==="CATEGORY_IN_USE_OR_CHANGED"?"removeBlocked":"failed";
            catalogStatus.textContent=words[catalogMessage];
            catalogStatus.scrollIntoView({block:"center"});
          }
        });
        item.append(remove);
      }
      return item;
    }));
    legalStatus.textContent = legalPending ? words.legalLoading : legalMessage ? words[legalMessage] ?? words.legalError :
      legalEntities.length ? "" : words.legalEmpty;
    renderEntitySelect(createEntitySelect, null, words);
    renderEntitySelect(projectEntitySelect, selected?.legalEntityId ?? null, words);
    projectEntityHistoryStatus.textContent = projectEntityLoading ? words.projectHistoryLoading :
      projectEntityError ? words.projectHistoryError : projectEntityEvents.length ? "" : words.projectHistoryEmpty;
    projectEntityHistoryMore.hidden = !projectEntityCursor || projectEntityLoading;
    projectEntityHistoryList.replaceChildren(...projectEntityEvents.map(event => {
      const item = document.createElement("li");
      const date = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" }).format(event.occurredAt);
      const action = words[event.action === "assigned" ? "entityAssigned" : event.action === "removed" ? "entityRemoved" : "entityChanged"];
      const from = event.oldName ?? words.legalNoEntity;
      const to = event.newName ?? words.legalNoEntity;
      item.textContent = [date, action, event.actorUsername ?? words.legalUnknownActor, from + " → " + to, event.reason].join(" · ");
      return item;
    }));
    legalList.replaceChildren(...legalEntities.map(entity => {
      const item = document.createElement("li");
      item.className = "legal-entity-row";
      const fields = document.createElement("div");
      fields.className = "legal-entity-fields";
      const makeField = (labelText, value, name, maxLength) => {
        const label = document.createElement("label");
        label.textContent = labelText;
        const input = document.createElement("input");
        input.name = name;
        input.value = value ?? "";
        input.maxLength = maxLength;
        input.required = name !== "taxIdentifier";
        if (name === "country") { input.pattern = "[A-Za-z]{2}"; input.maxLength = 2; }
        label.append(input);
        fields.append(label);
        return input;
      };
      const name = makeField(words.legalName, entity.name, "name", 120);
      const country = makeField(words.legalCountry, entity.country, "country", 2);
      const taxIdentifier = makeField(words.legalTaxId, entity.taxIdentifier, "taxIdentifier", 64);
      const reasonLabel = document.createElement("label");
      reasonLabel.textContent = words.legalReason;
      const reason = document.createElement("textarea");
      reason.maxLength = 500;
      reasonLabel.append(reason);
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = words.catalogSave;
      save.addEventListener("click", async () => {
        if (!selected || !name.reportValidity() || !country.reportValidity()) return;
        if (reason.value.trim().length < 3) { legalMessage = "changeReasonRequired"; render(); return; }
        const book = selected;
        save.disabled = true;
        legalMessage = undefined;
        try {
          await api("families/" + encodeURIComponent(book.familyId) + "/legal-entities/" + encodeURIComponent(entity.id), "PATCH", {
            name: name.value, country: country.value.toUpperCase(), taxIdentifier: taxIdentifier.value || null, reason: reason.value,
          });
          if (book !== selected) return;
          await loadLegalEntities(book);
          message = "saved";
        } catch (error) {
          if (book === selected) legalMessage = ({
            LEGAL_ENTITY_CONFLICT: "legalConflict", LEGAL_ENTITY_HISTORY_LOCKED: "legalHistoryLocked",
            CHANGE_REASON_REQUIRED: "changeReasonRequired",
          })[error.message] ?? "legalError";
        } finally {
          save.disabled = false;
          render();
        }
      });
      const archive = document.createElement("button");
      archive.type = "button";
      archive.textContent = entity.archivedAt ? words.legalRestore : words.legalArchive;
      archive.addEventListener("click", async () => {
        if (!selected) return;
        if (reason.value.trim().length < 3) { legalMessage = "changeReasonRequired"; render(); return; }
        const book = selected;
        archive.disabled = true;
        try {
          await api("families/" + encodeURIComponent(book.familyId) + "/legal-entities/" + encodeURIComponent(entity.id), "PATCH", {
            name: name.value, country: country.value.toUpperCase(), taxIdentifier: taxIdentifier.value || null,
            archived: !entity.archivedAt, reason: reason.value,
          });
          if (book !== selected) return;
          await loadLegalEntities(book);
          message = "saved";
        } catch (error) {
          if (book === selected) legalMessage = ({
            LEGAL_ENTITY_CONFLICT: "legalConflict", LEGAL_ENTITY_HISTORY_LOCKED: "legalHistoryLocked",
            CHANGE_REASON_REQUIRED: "changeReasonRequired",
          })[error.message] ?? "legalError";
        } finally {
          archive.disabled = false;
          render();
        }
      });
      const history = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = words.legalHistory;
      const historyList = document.createElement("ul");
      const familyId = selected.familyId;
      history.append(summary, historyList);
      history.addEventListener("toggle", async () => {
        if (!history.open || historyList.dataset.loaded === "true") return;
        historyList.replaceChildren(Object.assign(document.createElement("li"), { textContent: words.legalHistoryLoading }));
        try {
          const result = await api("families/" + encodeURIComponent(familyId) + "/legal-entities/" + encodeURIComponent(entity.id) + "/events", "GET");
          if (selected?.familyId !== familyId) return;
          historyList.replaceChildren(...(result.events.length ? result.events.map(event => {
            const row = document.createElement("li");
            const date = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" }).format(event.occurredAt);
            row.textContent = [date, words[event.action === "created" ? "legalCreated" : event.action === "baseline" ? "legalBaseline" :
              event.action === "archived" ? "legalArchivedChange" : event.action === "restored" ? "legalRestoredChange" : "legalUpdated"],
              event.actorUsername ?? words.legalUnknownActor, event.reason, event.name, event.country, event.taxIdentifier ?? "—"].join(" · ");
            return row;
          }) : [Object.assign(document.createElement("li"), { textContent: words.legalHistoryEmpty })]));
          historyList.dataset.loaded = "true";
        } catch {
          historyList.replaceChildren(Object.assign(document.createElement("li"), { textContent: words.legalError }));
        }
      });
      if (entity.archivedAt) item.classList.add("is-archived");
      item.append(fields, reasonLabel, save, archive, history);
      return item;
    }));
    ownDevices.render();
    supervisedDevices.render();
  }

  function renderArchivedProjects(words) {
    archivedStatus.textContent = archivedMessage ? words[archivedMessage] : "";
    archivedMore.hidden = !archivedCursor;
    archivedMore.disabled = archivedBusy;
    archivedList.replaceChildren(...archivedBooks.map(book => {
      const item = document.createElement("li");
      const restore = document.createElement("button");
      restore.type = "button";
      restore.textContent = words.archivedProjectRestore;
      restore.disabled = archivedBusy;
      restore.addEventListener("click", async () => {
        const space = selected;
        if (!space || space.familyId !== book.familyId || archivedBusy ||
            !window.confirm(words.archivedProjectConfirm)) return;
        archivedBusy = true;
        archivedMessage = archivedBooks.length ? undefined : "archivedProjectsLoading";
        renderArchivedProjects(words);
        try {
          await api(path(book) + scope(book), "PATCH", { archived: false });
          if (selected !== space) return;
          await refresh(book);
          message = "saved";
          render();
        } catch {
          if (selected === space) archivedMessage = "failed";
        } finally {
          if (selected === space) {
            archivedBusy = false;
            renderArchivedProjects(translations[locale()]);
          }
        }
      });
      item.append(book.name + " · " + book.currency + " ", restore);
      return item;
    }));
  }

  async function loadArchivedProjects(after = "") {
    const space = selected;
    if (!space || archivedBusy || !["owner", "administrator"].includes(space.role)) return;
    archivedBusy = true;
    archivedMessage = "archivedProjectsLoading";
    renderArchivedProjects(translations[locale()]);
    try {
      const query = new URLSearchParams({ familyId: space.familyId, archived: "true", after });
      const result = await api("books?" + query, "GET");
      if (selected !== space) return;
      archivedBooks = after ? [...archivedBooks, ...result.books] : result.books;
      archivedCursor = result.nextCursor;
      archivedMessage = archivedBooks.length ? undefined : "archivedProjectsEmpty";
    } catch {
      if (selected === space) archivedMessage = "failed";
    } finally {
      if (selected === space) {
        archivedBusy = false;
        renderArchivedProjects(translations[locale()]);
      }
    }
  }

  archivedPanel.addEventListener("toggle", () => {
    if (archivedPanel.open) void loadArchivedProjects();
  });
  archivedMore.addEventListener("click", () => {
    if (archivedCursor) void loadArchivedProjects(archivedCursor);
  });

  function open(book) {
    selected = book;
    archivedPanel.open = false;
    archivedBooks = [];
    archivedCursor = undefined;
    archivedMessage = undefined;
    archivedBusy = false;
    archivedList.replaceChildren();
    panel.hidden = !book || !["owner", "administrator"].includes(book.role);
    templatePanel.hidden = !book || !["owner", "administrator"].includes(book.role);
    const homeOwner=book?.kind==="household" && book.role==="owner";
    rename.hidden = book?.kind !== "project" && !homeOwner;
    for(const field of [projectEntitySelect,rename.elements.reason]){
      field.closest("label").hidden=homeOwner;
      field.disabled=homeOwner;
    }
    projectEntityHistory.hidden = book?.kind !== "project" || !["owner", "administrator"].includes(book?.role);
    projectEntityHistory.open = false;
    projectEntityEvents = [];
    projectEntityCursor = undefined;
    projectEntityLoading = false;
    projectEntityError = false;
    projectEntityLoaded = false;
    create.elements.currency.value = book?.currency ?? "USD";
    rename.elements.name.value = book?.name ?? "";
    account.reset();
    message = undefined;
    catalog = [];
    catalogPending = false;
    catalogMessage = undefined;
    categoryTemplates = [];
    templatePending = false;
    templateApplying = false;
    templateMessage = undefined;
    templateSelection = new Set();
    templateLocale = undefined;
    legalEntities = [];
    legalPending = false;
    legalMessage = undefined;
    catalogPanel.open = false;
    createEntitySelect.dataset.userSelected = "false";
    projectEntitySelect.dataset.userSelected = "false";
    ownDevices.reset();
    devices.open = false;
    deviceEpoch++;
    delegation.reset();
    familyDevices.hidden = !["owner","administrator"].includes(book?.role);
    familyDevices.open = false;
    supervisedDevices.reset();
    familyStatus.textContent = "";
    recoveryRow.hidden = true;
    recoveryLink.value = "";
    render();
    if (book && ["owner", "administrator"].includes(book.role)) {
      void loadCatalog(book);
      void loadLegalEntities(book);
      void loadCategoryTemplates(book);
    }
  }

  const scope = book => "?familyId=" + encodeURIComponent(book.familyId);
  const path = book => "books/" + encodeURIComponent(book.id);

  function renderEntitySelect(select, chosen, words) {
    if (!select) return;
    const previous = select.dataset.userSelected === "true" ? select.value : chosen ?? "";
    const visibleEntities = legalEntities.filter(entity => !entity.archivedAt || entity.id === chosen);
    const options = [new Option(words.legalNoEntity, ""), ...visibleEntities.map(entity => {
      const option = new Option(entity.name + " · " + entity.country +
        (entity.taxIdentifier ? " · " + entity.taxIdentifier : "") + (entity.archivedAt ? " · " + words.legalArchived : ""), entity.id);
      option.disabled = Boolean(entity.archivedAt);
      return option;
    })];
    select.replaceChildren(...options);
    select.value = visibleEntities.some(entity => entity.id === previous) ? previous : "";
  }

  async function loadLegalEntities(book) {
    legalPending = true;
    legalMessage = undefined;
    render();
    try {
      const items = [];
      let after = "";
      for (let page = 0; page < 10; page++) {
        const query = new URLSearchParams({ ...(after ? { after } : {}) });
        const result = await api("families/" + encodeURIComponent(book.familyId) + "/legal-entities?" + query, "GET");
        items.push(...result.legalEntities);
        after = result.nextCursor ?? "";
        if (!after) break;
        if (page === 9) throw new Error("legalLimit");
      }
      if (book === selected) legalEntities = items;
    } catch {
      if (book === selected) legalMessage = "legalError";
    } finally {
      if (book === selected) { legalPending = false; render(); }
    }
  }

  async function loadCategoryTemplates(book) {
    templatePending = true;
    templateMessage = undefined;
    templateLocale = locale();
    render();
    try {
      const query = new URLSearchParams({ familyId: book.familyId, locale: templateLocale });
      const result = await api(path(book) + "/category-templates?" + query, "GET");
      if (book === selected) {
        categoryTemplates = result.templates;
        templateSelection = new Set([...templateSelection].filter(key => !categoryTemplates.find(item => item.key === key)?.included));
      }
    } catch {
      if (book === selected) templateMessage = "templateLoadError";
    } finally {
      if (book === selected) { templatePending = false; render(); }
    }
  }

  templateApply.addEventListener("click", async () => {
    const book = selected;
    const keys = [...templateSelection].filter(key => !categoryTemplates.find(item => item.key === key)?.included);
    if (!book || !keys.length || templateApplying) return;
    templateApplying = true;
    templateMessage = undefined;
    render();
    try {
      const query = new URLSearchParams({ familyId: book.familyId, locale: locale() });
      await api(path(book) + "/category-templates?" + query, "POST", { templateKeys: keys });
      if (book !== selected) return;
      templateSelection.clear();
      await refresh(book,true);
      if (book.familyId===selected?.familyId && book.id===selected.id) {
        templateMessage="templateSaved";
        render();
      }
    } catch {
      if (book === selected) templateMessage = "templateError";
    } finally {
      if (book === selected) { templateApplying = false; render(); }
    }
  });

  document.querySelector("#locale").addEventListener("change", () => {
    if (selected && !templatePanel.hidden && templateLocale !== locale()) void loadCategoryTemplates(selected);
  });

  async function loadProjectEntityHistory(book, after = "") {
    projectEntityLoading = true;
    projectEntityError = false;
    render();
    try {
      const query = new URLSearchParams({ familyId: book.familyId, ...(after ? { after } : {}) });
      const result = await api(path(book) + "/legal-entity-events?" + query, "GET");
      if (book !== selected) return;
      projectEntityEvents = after ? [...projectEntityEvents, ...result.events] : result.events;
      projectEntityCursor = result.nextCursor ?? undefined;
      projectEntityLoaded = true;
    } catch {
      if (book === selected) projectEntityError = true;
    } finally {
      if (book === selected) { projectEntityLoading = false; render(); }
    }
  }

  createEntitySelect.addEventListener("change", () => { createEntitySelect.dataset.userSelected = "true"; });
  projectEntitySelect.addEventListener("change", () => { projectEntitySelect.dataset.userSelected = "true"; });
  projectEntityHistory.addEventListener("toggle", () => {
    if (projectEntityHistory.open && selected && !projectEntityLoaded) void loadProjectEntityHistory(selected);
  });
  projectEntityHistoryMore.addEventListener("click", () => {
    if (selected && projectEntityCursor) void loadProjectEntityHistory(selected, projectEntityCursor);
  });

  async function loadCatalog(book) {
    catalogPending = true;
    catalogMessage = undefined;
    render();
    try {
      const items = [];
      let after = "";
      let overLimit = false;
      for (let page = 0; page < 10; page++) {
        const query = new URLSearchParams({ familyId: book.familyId, includeArchived: "true", ...(after ? { after } : {}) });
        const result = await api(path(book) + "/accounts?" + query, "GET");
        items.push(...result.accounts);
        after = result.nextCursor ?? "";
        if (!after) break;
        if (page === 9) overLimit = true;
      }
      if (book !== selected) return;
      catalog = items;
      if (overLimit) catalogMessage = "catalogLimit";
    } catch {
      if (book === selected) catalogMessage = "catalogError";
    } finally {
      if (book === selected) {
        catalogPending = false;
        render();
      }
    }
  }
  const actions = new Map([
    [create, async (book, values) => {
      const { book: created } = await api("books", "POST", { familyId: book.familyId,
        name: values.get("name"), currency: values.get("currency"), timeZone: book.timeZone,
        legalEntityId: values.get("legalEntityId") || null });
      return created;
    }],
    [rename, async (book, values) => {
      const update = { name: values.get("name") };
      if(book.kind==="household"){
        await api(path(book)+scope(book),"PATCH",{...update,household:true,previousName:book.name});
        return book;
      }
      const legalEntityId = values.get("legalEntityId") || null;
      if (legalEntityId !== (book.legalEntityId ?? null)) {
        update.legalEntityId = legalEntityId;
        update.reason = values.get("reason");
      }
      await api(path(book) + scope(book), "PATCH", update);
      return book;
    }],
    [legalCreate, async (book, values) => {
      await api("families/" + encodeURIComponent(book.familyId) + "/legal-entities", "POST", {
        name: values.get("name"), country: values.get("country"), taxIdentifier: values.get("taxIdentifier") || null,
      });
      return book;
    }],
    [account, async (book, values) => {
      await api(path(book) + "/accounts" + scope(book), "POST", { name: values.get("name"), kind: values.get("kind") });
      return book;
    }],
  ]);

  for (const [form, action] of actions) {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!selected) return;
      const book = selected;
      const button = form.querySelector("button");
      button.disabled = true;
      message = undefined;
      render();
      try {
        const next = await action(book, new FormData(form));
        if (selected !== book) return;
        form.reset();
        if (form === create) form.elements.currency.value = book.currency;
        await refresh(next,form===account);
        message = "saved";
      } catch (error) {
        message = ({ CHANGE_REASON_REQUIRED: "changeReasonRequired", PROJECT_ENTITY_HISTORY_LOCKED: "projectHistoryLocked",
          LEGAL_ENTITY_HISTORY_LOCKED: "legalHistoryLocked", LEGAL_ENTITY_CONFLICT: "legalConflict" })[error.message] ?? "failed";
      } finally {
        button.disabled = false;
        render();
      }
    });
  }

  devices.addEventListener("toggle",()=>{
    if(devices.open)void ownDevices.open();
    else ownDevices.reset();
  });

  familyDevices.addEventListener("toggle", async () => {
    const epoch = ++deviceEpoch;
    delegation.reset();
    supervisedDevices.reset();
    familyStatus.textContent = recoveryLink.value = "";
    recoveryRow.hidden = true;
    if (!familyDevices.open || familyDevices.hidden || !selected) return;
    const book = selected;
    try {
      const path = "device-delegations" + scope(book);
      const permissions = await api(path,"GET");
      if (epoch !== deviceEpoch) return;
      delegation.show(permissions,path);
      if (permissions.role !== "owner" && !permissions.members.length) return;
      if(book===selected)await supervisedDevices.open(scope(book),permissions.role==="owner");
    } catch {
      if (epoch === deviceEpoch && book === selected) familyStatus.textContent = translations[locale()].failed;
    }
  });

  recoveryForm.addEventListener("submit", async event => {
    event.preventDefault();
    const book = selected;
    const epoch = deviceEpoch;
    if (!book || recoveryForm.hidden) return;
    const button = recoveryForm.querySelector("button");
    button.disabled = true;
    recoveryRow.hidden = true;
    familyStatus.textContent = "";
    try {
      const { path } = await api("device-management" + scope(book), "POST", { username: recoveryForm.elements.username.value });
      if (epoch !== deviceEpoch || book !== selected) return;
      recoveryLink.value = new URL(path, location.origin).href;
      recoveryRow.hidden = false;
      recoveryLink.focus();
      recoveryLink.select();
    } catch {
      if (epoch === deviceEpoch && book === selected) familyStatus.textContent = translations[locale()].failed;
    } finally {
      button.disabled = false;
    }
  });

  return { open, render };
}

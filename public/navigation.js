import { createDashboardShortcuts } from "./dashboard-shortcuts.js";
const groups = [
  ["home", ["workspace-title","entry","entries"]],
  ["records", ["reception","cash-notebook","money-calendar","cash-activity","transfer-panel","closure-panel","reconciliation-panel","suppliers-panel","invoice-inbox","inventory"]],
  ["analysis", ["report-panel","account-statement","trial-balance","cash-cut","fees","consolidation","budgets","savings","obligations","finance-contracts","loan-schedule","finance-preview","outlook","notice-panel"]],
  ["manage", ["manage-panel","catalog-panel","invite-panel","cashier-access","supervisor-management","new-family","platform-panel","history-import-panel","family-devices","devices-panel"]],
  ["support", ["workspace-help","telegram-profile","install-panel","diagnostic-log","logout-button"]],
];

const navIcons = {
  "money-calendar":"M3 5h18v16H3zM7 3v5m10-5v5M3 10h18M8 14h1m5 0h1m-7 3h1",
  "cash-cut":"M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6m-6 4h6m-6 4h2",
  budgets:"M10 3a9 9 0 1 0 11 11H10ZM14 3v7h7a9 9 0 0 0-7-7Z",
  home:"M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  records:"M5 3h14v18H5zM9 8h6M9 12h6M9 16h3",
  analysis:"M3 3v18h18M6 15l5-6 4 3 6-8m-5 0h5v5",
  charts:"M3 3v18h18M7 16v-4m6 4V5m6 11V9",
  manage:"M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z",
  support:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2c-1 .8-2 1.1-2 2.8M12 17v.1",
};

function groupIcon(key) {
  const ns="http://www.w3.org/2000/svg";
  const icon=document.createElementNS(ns,"svg");
  icon.setAttribute("viewBox","0 0 24 24");
  icon.setAttribute("aria-hidden","true");
  const path=document.createElementNS(ns,"path");
  path.setAttribute("d",navIcons[key]);
  icon.append(path);
  return icon;
}

const text = {
  es: {
    textSize:"Letra",normalText:"Normal",largeText:"Grande",largerText:"Muy grande",
    charts:"Gráficas", menu:"Menú", close:"Cerrar menú", nav:"Navegación", "diagnostic-log":"Diagnóstico", home:"Inicio", records:"Registros",
    analysis:"Análisis", manage:"Gestión", support:"Ayuda y acceso", settings:"Configuración", theme:"Tema", porcelain:"Porcelana", forest:"Bosque",
    ocean:"Azul noche", ink:"Negro intenso", shortcut:"+ Registrar", "workspace-title":"Mis espacios",
    reception:"Recepción · abrir y cerrar caja", "cash-notebook":"Movimientos de caja", entry:"Registrar movimiento", entries:"Últimos movimientos", "money-calendar":"Calendario",
    "cash-activity":"Atenciones", "transfer-panel":"Transferencias", "closure-panel":"Cierre de caja",
    "reconciliation-panel":"Conciliación", "suppliers-panel":"Proveedores", "account-statement":"Estado de cuenta", "trial-balance":"Balance de comprobación", "report-panel":"Informe por rubro",
    "cash-cut":"Cortes por caja", fees:"Honorarios por profesional", consolidation:"Resumen y monitor", budgets:"Presupuesto mensual", savings:"Metas e inversiones", obligations:"Por cobrar y pagar", outlook:"Capacidad de pago", "loan-schedule":"Simular cuotas", "finance-contracts":"Contratos de financiación", "finance-preview":"Simular préstamos y tarjetas", "invoice-inbox":"Bandeja de comprobantes", inventory:"Inventario", "cashier-access":"Accesos de caja", "supervisor-management":"Supervisión de cajas", "platform-panel":"Administración de plataforma","new-family":"Crear otra familia",
    "notice-panel":"Avisos", "manage-panel":"Administrar espacio", "catalog-panel":"Cuentas y rubros",
    "invite-panel":"Invitar", "history-import-panel":"Importar historial", "family-devices":"Dispositivos familiares",
    "devices-panel":"Mis dispositivos", "workspace-help":"Ayuda", "telegram-profile":"Mi Telegram", "install-panel":"Instalar acceso",
    "logout-button":"Ir al cierre de sesión",
  },
  en: {
    textSize:"Text",normalText:"Standard",largeText:"Large",largerText:"Extra large",
    charts:"Charts", menu:"Menu", close:"Close menu", nav:"Navigation", "diagnostic-log":"Diagnostics", home:"Home", records:"Records", analysis:"Analysis",
    manage:"Management", support:"Help and access", settings:"Settings", theme:"Theme", porcelain:"Porcelain", forest:"Forest", ocean:"Midnight blue",
    ink:"Deep black", shortcut:"+ Record", "workspace-title":"My spaces", reception:"Reception · open and close", "cash-notebook":"Cash movements", entry:"Record transaction",
    entries:"Recent transactions", "money-calendar":"Calendar", "cash-activity":"Visits", "transfer-panel":"Transfers",
    "closure-panel":"Cash close", "reconciliation-panel":"Reconciliation", "suppliers-panel":"Suppliers",
    "account-statement":"Account statement", "trial-balance":"Trial balance", "report-panel":"Category report", "cash-cut":"Cash reports", fees:"Professional fees", consolidation:"Summary and monitor",
    budgets:"Monthly budget", savings:"Goals and investments", obligations:"Receivables and payables", outlook:"Payment capacity", "loan-schedule":"Loan calculator", "finance-contracts":"Financing contracts", "finance-preview":"Simulate loans and cards", "invoice-inbox":"Invoice inbox", inventory:"Inventory", "cashier-access":"Cashier access", "supervisor-management":"Cash supervision", "platform-panel":"Platform administration","new-family":"Create another family", "notice-panel":"Notices", "manage-panel":"Manage space", "catalog-panel":"Accounts and categories",
    "invite-panel":"Invite", "history-import-panel":"Import history", "family-devices":"Family devices",
    "devices-panel":"My devices", "workspace-help":"Help", "telegram-profile":"My Telegram", "install-panel":"Install shortcut", "logout-button":"Go to sign out",
  },
};

const preference = key => {
  try { return localStorage.getItem("finansas.ui."+key); } catch { return null; }
};
function remember(key,value) {
  try { localStorage.setItem("finansas.ui."+key,String(value)); } catch { /* A private tab may block storage. */ }
}

export function createNavigation() {
  const get = id => document.getElementById(id);
  const workspace = get("workspace");
  const menu = get("navigation");
  const toggle = get("nav-toggle");
  const shortcut = get("quick-entry");
  const close = get("nav-close");
  const nav = menu.querySelector("nav");
  const platform = matchMedia("(min-width: 72rem)");
  const prefs=get("preferences");
  const dismiss=event=>{
    if(prefs?.open && !prefs.contains(event.target)) prefs.open=false;
  };
  document.addEventListener("pointerdown",dismiss);
  document.addEventListener("focusin",dismiss);
  prefs?.addEventListener("keydown",event=>{
    if(event.key==="Escape"){
      prefs.open=false;
      prefs.querySelector("summary").focus();
      event.stopPropagation();
    }
  });
  const theme = get("appearance");
  const rows = [];
  let desktopOpen = preference("desktop") !== "false";
  let active = "workspace-title";
  let language;

  function applyTheme(value) {
    theme.value = ["porcelain","forest","ocean","ink"].includes(value) ? value : "porcelain";
    document.documentElement.dataset.theme = theme.value;
    document.querySelector('meta[name="theme-color"]').content =
      {porcelain:"#f2f5f8",forest:"#102523",ocean:"#101e36",ink:"#050505"}[theme.value];
  }
  const size=get("text-size");
  const locale=get("locale");
  function applySize(value){
    size.value=["normal","large","larger"].includes(value)?value:"normal";
    document.documentElement.dataset.textSize=size.value;
  }
  applySize(preference("text-size"));
  size.addEventListener("change",()=>{
    applySize(size.value);
    remember("text-size",size.value);
  });
  if(preference("locale")==="en") locale.value="en";
  locale.addEventListener("change",()=>remember("locale",locale.value));
  applyTheme(preference("theme"));
  theme.addEventListener("change",()=>{
    applyTheme(theme.value);
    remember("theme",theme.value);
  });

  const homeButton=document.createElement("button");
  homeButton.type="button";
  homeButton.id="nav-home";
  homeButton.style.width="100%";
  const charts=document.createElement("button");
  charts.id="nav-charts";
  charts.type="button";
  charts.hidden=true;
  charts.setAttribute("aria-haspopup","dialog");
  charts.setAttribute("aria-controls","category-charts");
  const chartLabel=document.createElement("span");
  chartLabel.dataset.navLabel="charts";
  charts.append(groupIcon("charts"),chartLabel);
  const reportPanel=get("report-panel");
  charts.addEventListener("click",()=>{
    if (!reportPanel || reportPanel.closest("[hidden]")) return;
    visit(reportPanel);
    reportPanel.dispatchEvent(new Event("open-charts"));
  });
  nav.before(homeButton,charts);

  function compactGroups(){
    homeButton.hidden=platform.matches;
    for(const [i,group] of Array.from(nav.children).entries()){
      const key=groups[i][0];
      if(platform.matches){
        group.removeAttribute("name");
        const saved=preference(key);
        group.open=saved===null ? ["home","records","analysis"].includes(key) : saved==="true";
      }else{
        group.open=false;
        group.name="mobile-navigation";
      }
    }
  }
  function foldPanels(target){
    if(platform.matches)return;
    for(const panel of workspace.querySelectorAll("details[open]")){
      if(!panel.contains(target))panel.open=false;
    }
  }
  function home(){
    visit(get("workspace-title"));
    window.scrollTo({top:0,behavior:"instant"});
  }
  homeButton.addEventListener("click",home);
  function updateLayout() {
    toggle.setAttribute("aria-expanded",String(menu.open));
    document.body.classList.toggle("with-rail",platform.matches && menu.open);
    document.body.classList.toggle("menu-modal",!platform.matches && menu.open);
  }

  function syncLayout() {
    if (menu.open && (workspace.hidden || menu.matches(":modal")===platform.matches)) menu.close();
    // A responsive desktop rail is passive. dialog.show() would autofocus its
    // close button during resize, stealing the next keystroke from the form.
    // Explicit menu actions below still use show() or showModal().
    if (platform.matches && !workspace.hidden && desktopOpen && !menu.open) menu.open = true;
    updateLayout();
  }

  function setMenu(open) {
    if (platform.matches) {
      desktopOpen = open;
      remember("desktop",desktopOpen);
    }
    if (!open) menu.close();
    else if (!menu.open && !workspace.hidden) {
      if (platform.matches) menu.show();
      else { compactGroups(); menu.showModal(); menu.scrollTop=nav.scrollTop=0; }
    }
    updateLayout();
  }

  function highlight(id) {
    active = id;
    for (const {link,target,section} of rows) {
      if (target.id===id) {
        link.setAttribute("aria-current","location");
        if(platform.matches)section.open = true;
      } else link.removeAttribute("aria-current");
    }
  }

  function visit(target) {
    if (!target || target.closest("[hidden]")) return;
    if (menu.matches(":modal")) setMenu(false);
    foldPanels(target);
    for (let parent=target;parent;parent=parent.parentElement) {
      if (parent.tagName==="DETAILS") parent.open=true;
    }
    highlight(target.id);
    const focus = target.tagName==="DETAILS" ? target.querySelector("summary") : target;
    if (!focus.matches("button,summary,select,input")) focus.tabIndex=-1;
    focus.focus({preventScroll:true});
    target.scrollIntoView({block:"start",behavior:"instant"});
  }

  for (const [key,ids] of groups) {
    const section = document.createElement("details");
    const title = document.createElement("summary");
    const label = document.createElement("span");
    label.dataset.navLabel=key;
    title.append(groupIcon(key),label);
    section.append(title);
    const saved = preference(key);
    section.open = saved===null ? ["home","records","analysis"].includes(key) : saved==="true";
    section.addEventListener("toggle",()=>{if(platform.matches)remember(key,section.open);});
    for (const id of ids) {
      const target = get(id);
      if (!target) continue;
      const link = document.createElement("button");
      link.type="button";
      link.dataset.navLabel=id;
      link.dataset.target=id;
      link.addEventListener("click",()=>visit(target));
      section.append(link);
      rows.push({link,target,section});
    }
    nav.append(section);
  }
  const dashboard=createDashboardShortcuts(groups,visit,groupIcon);
  function syncAccess() {
    toggle.hidden = workspace.hidden;
    charts.hidden = !reportPanel || !!reportPanel.closest("[hidden]");
    dashboard.sync(language,text[language]);
    const hideEntry = !!get("entry").closest("[hidden]");
    if (shortcut.hidden !== hideEntry) shortcut.hidden = hideEntry;
    document.body.classList.toggle("signed-in",!workspace.hidden);
    for (const {link,target} of rows) {
      link.hidden = !!target.closest("[hidden]") || (target.id==="entries" && !target.children.length);
    }
    for (const section of nav.children) section.hidden = !section.querySelector("button:not([hidden])");
    if (rows.some(row=>row.target.id===active && row.link.hidden)) highlight("workspace-title");
    syncLayout();
  }
  const observer = new MutationObserver(syncAccess);
  observer.observe(workspace,{attributes:true,subtree:true,attributeFilter:["hidden"]});
  observer.observe(get("entries"),{childList:true});
  toggle.addEventListener("click",()=>setMenu(!menu.open));
  compactGroups();
  close.addEventListener("click",()=>{
    if(menu.matches(":modal"))return home();
    setMenu(false);toggle.focus();
  });
  menu.addEventListener("cancel",event=>{
    if(menu.matches(":modal")){event.preventDefault();home();toggle.focus({preventScroll:true});}
  });
  menu.addEventListener("close",updateLayout);
  menu.addEventListener("click",event=>{
    if (menu.matches(":modal") && event.target===menu && event.clientX>menu.getBoundingClientRect().right) home();
  });
  document.addEventListener("keydown",event=>{
    if (event.key==="Escape" && menu.open && !menu.matches(":modal") && menu.contains(document.activeElement)) {
      setMenu(false);
      toggle.focus();
    }
  });
  platform.addEventListener("change",()=>{compactGroups();syncLayout();});
  shortcut.addEventListener("click",()=>visit(get("entry")));
  get("books").addEventListener("change",()=>highlight("workspace-title"));
  workspace.addEventListener("click",event=>{
    const details = event.target.closest("summary")?.parentElement;
    if(details && rows.some(row=>row.target===details)){
      if(!details.open && !platform.matches && !details.parentElement.closest("details")){
        const top=details.getBoundingClientRect().top;
        foldPanels(details);
        window.scrollBy({top:details.getBoundingClientRect().top-top,behavior:"instant"});
      }
      highlight(details.id);
    }
  });
  highlight(active);
  syncAccess();
  function renderNavigation(locale){
    if (language===locale) return;
    language=locale;
    const words = text[locale];
    dashboard.sync(language,words);
    for (const node of document.querySelectorAll("[data-nav-label]")) node.textContent=words[node.dataset.navLabel];
    homeButton.textContent=locale==="es"?"Volver al inicio":"Back to home";
    nav.setAttribute("aria-label",words.nav);
    menu.setAttribute("aria-label",words.nav);
    close.setAttribute("aria-label",words.close);
  }
  renderNavigation.selectBook=book=>{
    dashboard.selectBook(book);
    dashboard.sync(language,text[language]);
  };
  renderNavigation.visit=visit;
  return renderNavigation;
}

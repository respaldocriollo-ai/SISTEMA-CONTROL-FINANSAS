const translations = {
  es: {
    "manage-title": "Administrar espacio", "project-name-label": "Nuevo proyecto en la familia activa",
    "project-currency-label": "Moneda (ISO)", "project-create-button": "Crear proyecto",
    "project-rename-label": "Nombre del proyecto activo", "project-rename-button": "Guardar nombre",
    "account-name-label": "Nombre de cuenta o rubro", "account-kind-label": "Tipo",
    "account-create-button": "Crear cuenta o rubro", "devices-title": "Dispositivos de confianza",
    cash: "Cuenta de efectivo", income: "Rubro de ingreso", expense: "Rubro de egreso",
    "family-devices-title": "Dispositivos de la familia y del equipo", "device-recovery-user": "Usuario que necesita recuperar el acceso",
    "device-recovery-button": "Generar enlace de reemplazo", "device-recovery-label": "Copia el enlace de un solo uso",
    revoke: "Bloquear", expires: "Vence", deviceEmpty: "No tienes dispositivos de confianza activos.",
    saved: "Cambios guardados.", failed: "No se pudo completar la operación.",
  },
  en: {
    "manage-title": "Manage workspace", "project-name-label": "New project in the active family",
    "project-currency-label": "Currency (ISO)", "project-create-button": "Create project",
    "project-rename-label": "Active project name", "project-rename-button": "Save name",
    "account-name-label": "Account or category name", "account-kind-label": "Type",
    "account-create-button": "Create account or category", "devices-title": "Trusted devices",
    cash: "Cash account", income: "Income category", expense: "Expense category",
    "family-devices-title": "Family and team devices", "device-recovery-user": "Username needing access recovery",
    "device-recovery-button": "Generate replacement link", "device-recovery-label": "Copy the one-time link",
    revoke: "Block", expires: "Expires", deviceEmpty: "You have no active trusted devices.",
    saved: "Changes saved.", failed: "Could not complete the request.",
  },
};

export function createManagement({ locale, refresh }) {
  const panel = document.querySelector("#manage-panel");
  const create = document.querySelector("#project-create");
  const rename = document.querySelector("#project-rename");
  const account = document.querySelector("#account-create");
  const devices = document.querySelector("#devices-panel");
  const list = document.querySelector("#devices");
  const familyDevices = document.querySelector("#family-devices");
  const familyList = document.querySelector("#family-device-list");
  const familyStatus = document.querySelector("#family-device-status");
  const recoveryForm = document.querySelector("#device-recovery-form");
  const recoveryRow = document.querySelector("#device-recovery-row");
  const recoveryLink = document.querySelector("#device-recovery-link");
  let selected;
  let message;
  let deviceMessage;
  let activeDevices;

  async function api(path, method, data) {
    const response = await fetch("/api/v1/" + path, {
      method,
      ...(data ? { headers: { "content-type": "application/json" }, body: JSON.stringify(data) } : {}),
    });
    if (!response.ok) throw new Error();
    return response.json();
  }

  function render() {
    const words = translations[locale()];
    for (const [id, text] of Object.entries(words)) {
      const element = document.getElementById(id);
      if (element) element.textContent = text;
    }
    for (const option of account.elements.kind.options) option.textContent = words[option.value];
    document.querySelector("#manage-status").textContent = message ? words[message] : "";
    document.querySelector("#devices-status").textContent = deviceMessage
      ? words[deviceMessage] : activeDevices?.length === 0 ? words.deviceEmpty : "";
    const date = new Intl.DateTimeFormat(locale(), { dateStyle: "medium" });
    list.replaceChildren(...(activeDevices ?? []).map(device => {
      const item = document.createElement("li");
      item.append(device.label + " · " + date.format(device.createdAt) + " · " + words.expires + " " + date.format(device.expiresAt) + " ");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = words.revoke;
      button.addEventListener("click", async () => {
        button.disabled = true;
        deviceMessage = undefined;
        try {
          await api("auth/devices/" + device.id, "DELETE");
          activeDevices = activeDevices.filter(other => other.id !== device.id);
        } catch {
          deviceMessage = "failed";
        }
        render();
      });
      item.append(button);
      return item;
    }));
  }

  function open(book) {
    selected = book;
    panel.hidden = !book || !["owner", "administrator"].includes(book.role);
    rename.hidden = book?.kind !== "project";
    create.elements.currency.value = book?.currency ?? "USD";
    rename.elements.name.value = book?.name ?? "";
    account.reset();
    message = undefined;
    activeDevices = undefined;
    deviceMessage = undefined;
    devices.open = false;
    familyDevices.hidden = book?.role !== "owner";
    familyDevices.open = false;
    familyList.replaceChildren();
    familyStatus.textContent = "";
    recoveryRow.hidden = true;
    recoveryLink.value = "";
    render();
  }

  const scope = book => "?familyId=" + encodeURIComponent(book.familyId);
  const path = book => "books/" + encodeURIComponent(book.id);
  const actions = new Map([
    [create, async (book, values) => {
      const { book: created } = await api("books", "POST", { familyId: book.familyId,
        name: values.get("name"), currency: values.get("currency"), timeZone: book.timeZone });
      return created;
    }],
    [rename, async (book, values) => {
      await api(path(book) + scope(book), "PATCH", { name: values.get("name") });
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
        await refresh(next);
        message = "saved";
      } catch {
        message = "failed";
      } finally {
        button.disabled = false;
        render();
      }
    });
  }

  devices.addEventListener("toggle", async () => {
    if (!devices.open) return;
    deviceMessage = undefined;
    try {
      activeDevices = (await api("auth/devices", "GET")).devices;
    } catch {
      deviceMessage = "failed";
    }
    render();
  });

  familyDevices.addEventListener("toggle", async () => {
    if (!familyDevices.open || !selected) return;
    const book = selected;
    const route = "device-management";
    try {
      const { devices: items } = await api(route + scope(book), "GET");
      if (book !== selected) return;
      familyList.replaceChildren(...items.map(device => {
        const item = document.createElement("li");
        item.append(device.username + " · " + device.label + " ");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = translations[locale()].revoke;
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            await api(route + "/" + device.id + scope(book), "DELETE");
            item.remove();
          } catch {
            if (book === selected) familyStatus.textContent = translations[locale()].failed;
            button.disabled = false;
          }
        });
        item.append(button);
        return item;
      }));
    } catch {
      if (book === selected) familyStatus.textContent = translations[locale()].failed;
    }
  });

  recoveryForm.addEventListener("submit", async event => {
    event.preventDefault();
    const book = selected;
    if (!book) return;
    const button = recoveryForm.querySelector("button");
    button.disabled = true;
    recoveryRow.hidden = true;
    familyStatus.textContent = "";
    try {
      const { path } = await api("device-management" + scope(book), "POST", { username: recoveryForm.elements.username.value });
      if (book !== selected) return;
      recoveryLink.value = new URL(path, location.origin).href;
      recoveryRow.hidden = false;
      recoveryLink.focus();
      recoveryLink.select();
    } catch {
      if (book === selected) familyStatus.textContent = translations[locale()].failed;
    } finally {
      button.disabled = false;
    }
  });

  return { open, render };
}

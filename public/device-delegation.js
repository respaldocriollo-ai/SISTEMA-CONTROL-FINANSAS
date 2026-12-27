const labels = {
  es: {
    admin: "Administrador de confianza", code: "Código nuevo de tu autenticador (6 dígitos)",
    grant: "Autorizar ayuda", revoke: "Retirar permiso",
    active: "con permiso", inactive: "sin permiso",
    owner: "La persona autorizada podrá bloquear tus dispositivos y generar un enlace de reemplazo de 24 horas. Seguirás necesitando tu contraseña. Retirar el permiso invalida sus enlaces.",
    administrator: "Solo puedes ayudar a quienes te autorizaron. El enlace dura 24 horas y exige la contraseña de su titular.",
    empty: "Ningún titular ha autorizado tu ayuda.",
    none: "Para recibir ayuda en caso de pérdida, invita primero a un administrador de la familia.",
    INVALID_TOTP: "Usa el siguiente código del autenticador. Cada código se acepta una sola vez.",
    RATE_LIMIT: "Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.",
    failed: "Vuelve a abrir Dispositivos para comprobar los permisos actuales.",
    granted: "Permiso concedido.", removed: "Permiso retirado y enlaces pendientes invalidados."
  },
  en: {
    admin: "Trusted administrator", code: "New authenticator code (6 digits)",
    grant: "Authorize assistance", revoke: "Withdraw permission",
    active: "authorized", inactive: "not authorized",
    owner: "This person can block your devices and issue a 24-hour replacement link. Your password is still required. Withdrawing permission invalidates their links.",
    administrator: "You can only help people who authorized you. Each link lasts 24 hours and requires the owner's password.",
    empty: "No owner has authorized you to help.",
    none: "Invite a family administrator first to get help if you lose your phone.",
    INVALID_TOTP: "Use the next authenticator code. Each code can only be used once.",
    RATE_LIMIT: "Too many attempts. Wait 15 minutes before trying again.",
    failed: "Reopen Devices to check current permissions.",
    granted: "Permission granted.", removed: "Permission withdrawn and pending links invalidated."
  }
};

export function createDelegation(api, locale, recovery) {
  const form = document.querySelector("#delegation-form");
  const info = document.querySelector("#delegation-info");
  const status = document.querySelector("#delegation-status");
  const [person, pin] = form.querySelectorAll("span");
  const { username, code } = form.elements;
  const button = form.querySelector("button");
  const original = recovery.elements.username;
  let current;
  function reset() {
    current = undefined;
    form.hidden = recovery.hidden = true;
    code.value = original.value = "";
    username.replaceChildren();
    recovery.elements.username.replaceWith(original);
    status.textContent = info.textContent = "";
  }
  function render() {
    if (!current) return;
    const words = labels[locale()];
    const {members,role,busy,message} = current;
    info.textContent = words[members.length ? role : role === "owner" ? "none" : "empty"];
    status.textContent = words[message] || "";
    if (role !== "owner" || !members.length) return;
    person.textContent = words.admin;
    pin.textContent = words.code;
    const index = Math.max(0,username.selectedIndex);
    username.replaceChildren(...members.map(m => new Option(m.username + " · " + words[m.enabled ? "active" : "inactive"],m.username)));
    username.selectedIndex = index;
    button.textContent = words[members[index].enabled ? "revoke" : "grant"];
    username.disabled = code.disabled = button.disabled = busy;
    form.hidden = false;
  }
  function show(data,path) {
    current = {...data,path,busy:false};
    if (data.role === "administrator") {
      const list = document.createElement("select");
      list.name = "username";
      list.required = true;
      list.append(...data.members.map(m => new Option(m.username,m.username)));
      original.replaceWith(list);
    }
    recovery.hidden = data.role !== "owner" && !data.members.length;
    render();
  }
  username.onchange = () => {
    code.value = "";
    if (current) current.message = "";
    render();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const session = current;
    if (!session || session.role !== "owner" || session.busy) return;
    const member = session.members[username.selectedIndex];
    const body = {username:member.username,revision:member.revision,enabled:!member.enabled,code:code.value};
    code.value = "";
    session.busy = true;
    session.message = "";
    render();
    try {
      const result = await api(session.path,"PUT",body);
      if (current !== session) return;
      Object.assign(member,result);
      session.message = result.enabled ? "granted" : "removed";
    } catch (error) {
      if (current !== session) return;
      session.message = ["INVALID_TOTP","RATE_LIMIT"].includes(error.message) ? error.message : "failed";
      if (session.message === "failed") return render();
    }
    session.busy = false;
    render();
  };
  return {reset,show,render};
}

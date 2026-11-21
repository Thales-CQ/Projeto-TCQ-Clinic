export const navigationItems = [
  {
    id: "inicio", label: "Início", icon: "home", href: "#/inicio",
  },
  {
    id: "pacientes", label: "Pacientes", icon: "patients",
    children: [
      {
        id: "pacientes-consultar", routeId: "pacientes-consultar", pageId: "pacientes",
        label: "Consultar pacientes", icon: "search", href: "#/pacientes/consultar", view: "consultar",
        permission: "patients.view",
      },
      {
        id: "pacientes-cadastrar", routeId: "pacientes-cadastrar", pageId: "pacientes",
        label: "Cadastrar paciente", icon: "userPlus", href: "#/pacientes/cadastrar", view: "cadastrar",
        permission: "patients.create",
      },
    ],
  },
  {
    id: "profissionais", label: "Profissionais", icon: "stethoscope",
    children: [
      {
        id: "profissionais-consultar", routeId: "profissionais-consultar", pageId: "profissionais",
        label: "Consultar profissionais", icon: "stethoscope", href: "#/profissionais/consultar", view: "consultar",
        permission: "professionals.view",
      },
      {
        id: "profissionais-cadastrar", routeId: "profissionais-cadastrar", pageId: "profissionais",
        label: "Cadastrar profissional", icon: "clipboardPlus", href: "#/profissionais/cadastrar", view: "cadastrar",
        permission: "professionals.create",
        requiredPermissions: ["professionals.view", "professionals.create"],
      },
      {
        id: "especialidades", routeId: "especialidades", pageId: "especialidades",
        label: "Especialidades", icon: "specialty", href: "#/profissionais/especialidades", view: "consultar",
        permission: "specialties.view",
      },
    ],
  },
  {
    id: "configuracoes", label: "Configurações", icon: "settings",
    children: [
      {
        id: "aparencia", routeId: "aparencia", pageId: "aparencia",
        label: "Aparência", icon: "appearance", href: "#/configuracoes/aparencia", view: "aparencia",
      },
      {
        id: "usuarios-consultar", routeId: "usuarios-consultar", pageId: "usuarios",
        label: "Consultar colaboradores", icon: "users", href: "#/usuarios/consultar", view: "consultar",
        permission: "users.view",
      },
      {
        id: "usuarios-cadastrar", routeId: "usuarios-cadastrar", pageId: "usuarios",
        label: "Cadastrar colaborador", icon: "account", href: "#/usuarios/cadastrar", view: "cadastrar",
        permission: "users.create",
        requiredPermissions: ["users.view", "users.create", "users.assign_profiles"],
      },
      {
        id: "perfis-consultar", routeId: "perfis-consultar", pageId: "perfis",
        label: "Consultar perfis", icon: "profile", href: "#/perfis/consultar", view: "consultar",
        permission: "profiles.view",
      },
      {
        id: "perfis-cadastrar", routeId: "perfis-cadastrar", pageId: "perfis",
        label: "Cadastrar perfil", icon: "shield", href: "#/perfis/cadastrar", view: "cadastrar",
        permission: "profiles.create",
        requiredPermissions: ["profiles.view", "profiles.create"],
      },
      {
        id: "integracao", routeId: "integracao-cep", pageId: "integracao",
        label: "Integração", icon: "plug", href: "#/configuracoes/integracao",
        permission: "integrations.cep.view",
      },
      {
        id: "profissoes", routeId: "profissoes", pageId: "profissoes",
        label: "Profissões e registros", icon: "badge", href: "#/configuracoes/profissoes", view: "configurar",
        permission: "professions.view",
        requiredPermissionSets: [["professions.view"], ["system_settings.view"]],
      },
      {
        id: "catalogos", routeId: "catalogos", pageId: "catalogos",
        label: "Catálogos de referência", icon: "catalog", href: "#/configuracoes/catalogos", view: "consultar",
        permission: "reference_catalogs.view",
      },
    ],
  },
];

// Stable objects keep useSyncExternalStore snapshots consistent.
function flattenNavigation(items, moduleId, pageId) {
  return items.flatMap((item) => {
    const currentModuleId = moduleId ?? item.id;
    const currentPageId = item.pageId ?? pageId;
    if (item.disabled) return [];
    if (item.children?.length) return flattenNavigation(item.children, currentModuleId, currentPageId);
    return [{ ...item, routeId: item.routeId ?? item.id, id: currentPageId ?? currentModuleId, moduleId: currentModuleId }];
  });
}

const destinations = flattenNavigation(navigationItems);

export function isAdminAwaitingCepPermission(destination, user) {
  return destination?.id === "integracao"
    && user?.is_admin === true
    && !(Array.isArray(user?.permissions)
      && user.permissions.includes("integrations.cep.view"));
}

// Personal account destinations remain hash-addressable without appearing in the main menu.
// Exported so the Bandeja mobile drawer reuses the very same route definitions.
export const accountNavigationItems = Object.freeze([
  Object.freeze({
    id: "meu-perfil", moduleId: "minha-conta", routeId: "meu-perfil",
    label: "Meu perfil", icon: "profile", href: "#/minha-conta", view: "perfil",
  }),
  Object.freeze({
    id: "alterar-senha", moduleId: "minha-conta", routeId: "alterar-senha",
    label: "Alterar senha", icon: "key", href: "#/alterar-senha", view: "senha",
  }),
]);

destinations.push(...accountNavigationItems);

const LISTING_MODULE_IDS = new Set(["pacientes", "usuarios", "perfis", "profissionais"]);

const PERMISSION_PREFIXES = Object.freeze({
  pacientes: "patients",
  usuarios: "users",
  perfis: "profiles",
  profissionais: "professionals",
  especialidades: "specialties",
  profissoes: "professions",
  catalogos: "reference_catalogs",
});

export function resolveDestination(hash) {
  const href = LISTING_MODULE_IDS.has(hash.replace("#/", "")) && hash.startsWith("#/")
    ? `${hash}/consultar`
    : hash;
  return destinations.find((item) => item.href === href) ?? destinations[0];
}

export function findDestination(destinationId) {
  const routeId = LISTING_MODULE_IDS.has(destinationId) ? `${destinationId}-consultar` : destinationId;
  return destinations.find((item) => item.routeId === routeId);
}


export function navigationForUser(user) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const can = (code) => permissions.includes(code);
  const hasPermissionSet = (sets) => sets.some((set) => set.every(can));

  function filterItems(items) {
    return items.flatMap((item) => {
      if (item.disabled) return [item];
      if (item.children?.length) {
        const children = filterItems(item.children);
        const hasAuthorizedChild = children.some((child) => !child.disabled);
        return hasAuthorizedChild ? [{ ...item, children }] : [];
      }
      if (item.requiredPermissionSets) {
        return hasPermissionSet(item.requiredPermissionSets) ? [item] : [];
      }
      if (item.requiredPermissions && !item.requiredPermissions.every(can)) return [];
      if (!item.permission || can(item.permission)) return [item];
      // Keep the activation route discoverable to a structural administrator
      // while the CEP permission migration is pending. The route shows a
      // dependency notice; the API remains protected by backend permissions.
      if (item.id === "integracao" && user?.is_admin === true) return [item];
      return [];
    });
  }

  return filterItems(navigationItems);
}

export function permissionForDestination(destination) {
  if (!destination) return null;
  if (destination.id === "integracao") return "integrations.cep.view";
  const prefix = PERMISSION_PREFIXES[destination.id];
  if (!prefix) return null;
  return `${prefix}.${destination.view === "cadastrar" ? "create" : "view"}`;
}

export function canAccessDestination(destination, user) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  if (isAdminAwaitingCepPermission(destination, user)) return true;
  if (destination?.requiredPermissionSets) {
    return destination.requiredPermissionSets.some((set) => set.every((code) => permissions.includes(code)));
  }
  const permission = permissionForDestination(destination);
  const required = destination?.requiredPermissions ?? (permission === null ? [] : [permission]);
  return required.every((code) => permissions.includes(code));
}

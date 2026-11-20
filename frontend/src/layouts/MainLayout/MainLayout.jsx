import Header from "../../components/Header/Header";
import Menu from "../../components/Menu/Menu";
import MobileNavigation from "../../components/MobileNavigation/MobileNavigation";
import { useAuth } from "../../hooks/useAuth";
import { useTheme } from "../../hooks/useTheme";
import "./MainLayout.css";

export default function MainLayout({ navigationItems = [], currentDestination, children }) {
  const { user, logout, operationLoading, error } = useAuth();
  const { skin } = useTheme();
  return (
    <div className="main-layout">
      <div className="main-layout__chrome">
        <Header user={user} onLogout={logout} operationLoading={operationLoading} />
        <Menu items={navigationItems} currentDestination={currentDestination} />
      </div>
      {skin === "tray" && (
        <MobileNavigation
          items={navigationItems}
          currentDestination={currentDestination}
          user={user}
          onLogout={logout}
          operationLoading={operationLoading}
        />
      )}
      <main className="main-layout__content">
        <div className="main-layout__panel">
          {error && <p className="main-layout__error" role="alert">{error}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

/**
 * «/» leitet auf die Startseite /start weiter (src/routes/index.tsx): vorübergehend (307), ohne Suchparameter
 * mitzunehmen und ohne Verlaufseintrag. Geprüft mit der echten beforeLoad-Funktion der Route in einem Router.
 */
import { QueryClient } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
  Outlet,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as IndexRoute } from "@/routes/index";

type AnyOptions = Parameters<typeof createRoute>[0];
function makeRouter(url: string) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const index = createRoute({
    getParentRoute: () => root,
    path: "/",
    beforeLoad: IndexRoute.options.beforeLoad,
  } as unknown as AnyOptions);
  const start = createRoute({
    getParentRoute: () => root,
    path: "start",
    component: () => <p>Startseite</p>,
  } as unknown as AnyOptions);
  const history = createMemoryHistory({ initialEntries: [url] });
  const router = createRouter({
    routeTree: root.addChildren([index, start]),
    history,
    context: { queryClient: new QueryClient() },
  });
  return { router, history };
}

describe("«/» → /start", () => {
  it("die Route selbst wirft eine vorübergehende Weiterleitung (307) auf /start, ersetzt den Verlaufseintrag", () => {
    let thrown: unknown;
    try {
      (IndexRoute.options.beforeLoad as unknown as () => void)();
    } catch (e) {
      thrown = e;
    }
    expect(isRedirect(thrown)).toBe(true);
    const r = thrown as Response & {
      options: { to: string; replace?: boolean; statusCode: number };
    };
    expect(r.options.to).toBe("/start");
    expect(r.options.replace).toBe(true);
    expect(r.status).toBe(307); // nicht 301/308: würde im Browser dauerhaft gespeichert
  });

  it("im Router: «/» landet auf /start", async () => {
    const { router } = makeRouter("/");
    await router.load();
    expect(router.state.location.pathname).toBe("/start");
  });

  it("Suchparameter auf «/» werden nicht weitergereicht (/start prüft seine eigenen)", async () => {
    const { router } = makeRouter("/?returnTo=https%3A%2F%2Fevil.example&x=1");
    await router.load();
    expect(router.state.location.pathname).toBe("/start");
    expect(router.state.location.searchStr).toBe("");
  });

  it("kein zusätzlicher Verlaufseintrag (Zurück führt nicht auf «/» zurück)", async () => {
    const { router, history } = makeRouter("/");
    await router.load();
    expect(history.length).toBe(1);
    expect(router.state.location.pathname).toBe("/start");
  });

  it("die frühere Prototyp-Übersicht ist nicht mehr erreichbar (keine Komponente an «/»)", () => {
    expect(IndexRoute.options.component).toBeUndefined();
  });
});

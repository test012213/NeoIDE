import type { EditorManager } from "./editor/editor";
import type { Explorer } from "./parts/explorer";
import type { SearchView } from "./parts/search";
import type { GitView } from "./parts/git";
import type { Panel } from "./parts/panel";
import type { Layout } from "./parts/layout";

/** Late-bound references between parts, filled in by main.ts during boot. */
export const app = {} as {
  editor: EditorManager;
  explorer: Explorer;
  search: SearchView;
  git: GitView;
  panel: Panel;
  layout: Layout;
};

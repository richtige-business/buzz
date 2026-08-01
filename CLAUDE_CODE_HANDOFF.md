# Übergabeprompt für Claude Code — deins Workspace exakt in Buzz integrieren

Kopiere ab hier den vollständigen Prompt in Claude Code.

---

Du arbeitest im bestehenden Buzz-Fork und sollst die bereits gemeinsam entworfene **deins Workspace UI pixelnah und funktional in die echte Buzz Desktop App integrieren**.

## Oberstes Ziel

Setze **nicht deine eigene Interpretation** und **keinen neuen Designentwurf** um. Die visuelle Source of Truth ist der bestehende interaktive localhost-Prototyp. Übernimm seine Kompositionen, Größenverhältnisse, Abstände, Orbs, Navbars, Widgets, Sidebar-Architektur und Seiten **eins zu eins**, und übersetze sie lediglich in die vorhandenen Buzz-Komponenten und Buzz-Theme-Tokens.

Das Produkt heißt `deins` (kleingeschrieben), aber im Header soll kein zusätzliches deins-Branding stehen. Buzz wird von einer teamzentrierten Kommunikationsplattform zu einem nutzerzentrierten persönlichen Agent-Workspace erweitert; seine Team-/Community-Funktionen bleiben vollständig erhalten und werden als **Spaces** zugänglich.

## Zwingende Arbeitsreihenfolge

1. Lies zuerst `AGENTS.md`, `CONTRIBUTING.md` und die relevanten Desktop-Dateien. Verstehe die bestehende Buzz-Architektur, bevor du UI-Code veränderst.
2. Öffne die visuelle Referenz und erfasse Screenshots aller relevanten States bei einem festen Desktop-Viewport (mindestens Home, Spaces, Chat, Canvas, Plugins, Projects, Library, Scheduled).
3. Öffne danach dieselben States der echten Buzz-App im selben Viewport.
4. Lege Referenz und Implementierung jeweils nebeneinander und vergleiche sichtbar: Position, Maße, Innenabstände, Typografie, Radius, Border, Farbe, Schatten und Hierarchie.
5. Implementiere additiv in den echten Buzz-AppShell. Ersetze niemals die bestehende App durch eine separate Demo-Shell.
6. Verifiziere nach jeder größeren Änderung erneut visuell und funktional. Behaupte keine Übereinstimmung, bevor der direkte Vergleich passt.

Wenn etwas nicht eindeutig aus den Referenzen hervorgeht, frage Luc **vor** einer gestalterischen Entscheidung.

## Repositories und Source of Truth

### Echte Buzz-App, die erweitert werden muss

- Repo: `/Users/lucrobuste/Desktop/Deins/runtime`
- Desktop-App: `/Users/lucrobuste/Desktop/Deins/runtime/desktop`
- Aktueller Branch: `feat/brain-view`
- Die App ist Tauri 2 + React 19 + TanStack Router + Tailwind/Buzz-Tokens.
- Vor jeder Arbeit: `git status` und `git diff` ansehen. Der Worktree enthält uncommittete Arbeit. Nichts resetten, löschen oder überschreiben, ohne die Änderungen sauber zu klassifizieren und Luc zu fragen.
- Die derzeitige Workspace-Implementierung im Worktree ist **keine Designreferenz**. Sie ist ein fehlgeschlagener/invollständiger Integrationsversuch. Nutze sie höchstens als technische Spur und vergleiche jede Zeile gegen die Referenz.

### Exakte interaktive Designreferenz

- Laufende Referenz: `http://localhost:55777/workspace-pages-v5.html`
- Exakte Quelldatei:
  `/Users/lucrobuste/.codex/visualizations/2026/07/31/019fb80d-6cea-7ef3-995a-cfcd60169b79/.superpowers/brainstorm/37577-1785502357/content/workspace-pages-v5.html`
- Weitere Zwischenstände im selben Ordner:
  - `workspace-terminal-ui-v3.html`
  - `workspace-shell-v4.html`
- Der `workspace-pages-v5.html`-Stand ist die primäre visuelle Referenz. Spätere, unten festgehaltene Entscheidungen überschreiben nur ausdrücklich genannte ältere Details.

### Bildreferenzen von ChatGPT/Claude

- `/Users/lucrobuste/Desktop/Bildschirmfoto 2026-07-31 um 13.45.07.png`
- `/Users/lucrobuste/Desktop/Bildschirmfoto 2026-07-31 um 13.52.23.png`
- `/Users/lucrobuste/Desktop/Bildschirmfoto 2026-07-31 um 13.52.43.png`
- `/Users/lucrobuste/Desktop/Bildschirmfoto 2026-07-31 um 13.53.50.png`
- `/Users/lucrobuste/Desktop/Bildschirmfoto 2026-07-31 um 15.46.11 2.png`

## Cortex-Kontext, den du zuerst lesen musst

Die aktuelle Architekturentscheidung steht hier:

1. `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/projects/deins-on-buzz.md`
   - Buzz ist der Runtime-/Collaboration-Substrat.
   - deins ist userzentriert; Home ist der persönliche Command Centre, Spaces enthält die persistenten Multi-Actor-Kontexte.
   - Bestehende Buzz-Profile, Channels, DMs, Communities, Relay-Logik und Agent-Funktionalität müssen erhalten bleiben.

2. `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/projects/multi-agent-canvas.md`
   - October-Referenz und Bedeutung des Canvas.
   - Über-Agent/Conductor, Bus, Agent Nodes, Browser Nodes, Chat/Terminal/Studio und Shared Intent.
   - Beachte: frühere Web-/Supabase-Stackentscheidungen sind historisch; `deins-on-buzz.md` überschreibt sie zugunsten von Buzz/Tauri/Nostr. Die Produkt- und Interaktionslogik bleibt relevant.

3. `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/projects/workspace-e2e-masterplan.md`

4. `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/projects/workspace-collaboration-and-security.md`

5. `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/design/workspace-design-prompt.md`

6. `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/log.md`, besonders der Eintrag vom 2026-07-31 „deins workspace shell — Home, Spaces and contextual navigation“.

## Canonical Galaxy Orb — nicht approximieren

Verwende den echten 3JS-Galaxy-Orb aus dem Cortex:

- Web Component: `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/design/terminal-nocturne/orb-galaxy.js`
- 3D-Mesh: `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/design/terminal-nocturne/models/Orb_9.glb`
- Handoff/Details:
  `/Users/lucrobuste/Desktop/Deins/cortex/brains/products-brain/agent-workspace-brain/design/terminal-nocturne/IMPLEMENT-handoff.md`
  und `README.md` im selben Ordner.

Nicht durch CSS-Radialgradienten, schwarze Ringe, Platzhalterkreise, handgezeichnete SVGs oder generierte PNGs ersetzen.

Wichtig für die Agent-Bar:

- Der animierte Orb muss die kreisförmige Agent-Fläche optisch vollständig ausfüllen.
- Kein großer dunkler/schwarzer leerer Ring um einen kleinen Orb.
- Die Agent-Bar muss exakt wie in `workspace-pages-v5.html` proportioniert sein: kompakt, schwebend, mit sauberem Innenabstand und Luft zum Header.
- Plus-Button für neue Agents ganz links.
- Die Agent-Bar ist global auf allen Seiten sichtbar und im Header wirklich zentriert.
- In Spaces fungiert sie als Agent Lens, nicht als zweites Channel-Navigationssystem.

## Nicht verhandelbare Produkt- und UI-Architektur

### 1. Bestehendes Buzz bleibt bestehen

- Die echte `AppShell`, `AppSidebar`, das Profil unten, Channels, DMs, Communities, Huddles, Search und Relay-Funktionen bleiben funktionsfähig.
- Keine separate `/workspace`-Demo als Produktlösung.
- Kein globaler Weiß/Schwarz-Neuentwurf. Verwende die bestehenden Buzz-Farben, Glass-Flächen, Border-, Radius-, Shadow- und Typografie-Tokens.
- Die Referenz gibt die Komposition vor; Buzz gibt die Theme-Styles vor.

Relevante Integrationspunkte:

- `desktop/src/app/AppShell.tsx`
- `desktop/src/app/AppTopChrome.tsx`
- `desktop/src/features/sidebar/ui/AppSidebar.tsx`
- `desktop/src/features/sidebar/ui/AppSidebarPinnedHeader.tsx`
- `desktop/src/app/routes.ts`
- `desktop/src/app/routes/*.tsx`
- `desktop/src/app/useAppNavigation.ts`
- Chat: `desktop/src/features/chat/`
- New message: `desktop/src/features/messages/`

### 2. Header links

Direkt rechts neben dem vorhandenen Sidebar-Toggle stehen freistehende Icons aus einer echten Icon-Library, ohne beschriftete Boxen; nur Tooltip beim Hover:

- Brain
- Marketplace
- Agents
- Inbox
- Calendar

Settings wurde ausdrücklich entfernt. Inbox steht nur hier und nicht zusätzlich in der Sidebar.

### 3. Global zentrierte Agent-Bar

- Immer sichtbar.
- Plus links, danach echte Galaxy-Orbs.
- Sauber vertikal im vorhandenen Buzz-Header zentriert und mit den Abständen der Referenz.
- Ein Agent-Klick setzt den aktiven Agenten bzw. in Spaces die Agent Lens.

### 4. App-Navigationsbar nur in Chat-Interfaces

Rechts neben der Agent-Bar erscheint nur dann eine zweite kompakte schwebende Bar, wenn tatsächlich ein Chat-Interface offen ist: persönlicher Chat, Recent Chat, DM, Channel oder Council.

Voreingestellte Apps/Tools:

- Browser
- Notion
- Canva
- HubSpot
- Salesforce
- Studio
- Terminal

Ein Klick öffnet die App als rechte Arbeitsfläche im aktiven Chat. Verwende echte Library-/Brand-Icons oder vorhandene Assets, keine Buchstaben- oder Mock-Icons.

### 5. Chat/Canvas-Toggle

- Nicht global im Hauptheader.
- Nicht auf Home- oder Spaces-Dashboards.
- Nur innerhalb des jeweiligen Chat-Headers, nach dem ChatGPT-Referenzprinzip.
- Jeder persönliche Chat, DM, Channel und Council hat einen zugehörigen Canvas.
- Chat bleibt die echte Buzz-Chat-Ansicht. Canvas ist die October-inspirierte Kooperationsfläche aus dem Cortex-Konzept.

## Sidebar exakt abbilden

### Home

Ganz oben:

1. Home/Spaces-Switch
2. bestehende Suche
3. Dashboard
4. Library
5. Projects
6. Scheduled/Automations — ein gemeinsames Konzept; kein zusätzliches „Workflows“-Duplikat
7. Plugins

Danach ein einziger Bereich **Recent chats** mit Plus im Section-Header und direkt darunter den Chat-Zeilen.

Aktueller Fehler, den du ausdrücklich vermeiden musst: kein eigenständiges Navigationselement „Recent Chats“ und darunter noch einmal ein separater „Recent“-Bereich. Das ist eine falsche Doppelung.

Unten bleibt die echte Buzz-Profilkarte unverändert erhalten.

### Spaces

Ganz oben dieselben scope-fähigen Ressourcen:

- Dashboard
- Library
- Projects
- Scheduled/Automations
- Plugins

Darunter in Buzz-Architektur, jeweils als eigene Section:

1. Councils
2. Channels
3. Direct messages
4. vorhandene Communities, wo Buzz sie strukturell führt

Keine zusammenfassende „Work Together“-Gruppe. Kein separates „Agent Teams“-Room-Element. Council ist strukturierte Deliberation; Channel ist ein persistenter Kommunikationsraum. Private Councils gehören ebenfalls in Spaces.

Library, Projects, Scheduled und Plugins sind zwischen Home und Spaces verbunden, aber scope-aware:

- In Spaces ist „Spaces only“ die Standardansicht.
- Nutzer kann auf Home oder All umschalten.

## Home Dashboard

Übernimm die Komposition aus `workspace-pages-v5.html` und den späteren Entscheidungen:

- Dashboard/Personal Command Centre, nicht „Solo“.
- Großer aktiver Galaxy-Orb deutlich zentriert.
- Begrüßung/„What should we work on?“ gemäß Referenz.
- Große, inhaltlich echte Widgets rund um den Orb, nicht kleine beliebige KPI-Chips.
- „Add widget“-Button oben rechts.
- Kompaktere Chatbar deutlich weiter unten, mit Projekt/Plugins/Agent-Team-Kontext und Vorschlägen darunter, wie in der Referenz.
- Keine globale Chat/Canvas-Umschaltung auf dem Dashboard.

## Spaces Dashboard

- Gleiche visuelle Sprache wie Home.
- Großer Conductor-Orb in der Mitte.
- Vier bis fünf aktive Agent-Orbs räumlich dahinter/seitlich gestaffelt.
- Der mittlere Über-Agent ist am größten.
- Große erklärende Insight-Karten rundherum: Council Insight, Channel Pulse, Needs Attention, Automation Health. Keine Mini-Widgets.
- Chatbar unten zum Fragen über alle Spaces/Starten eines Councils/Briefen der Agents.
- Add-widget oben rechts.
- Keine globale Chat/Canvas-Umschaltung auf dem Dashboard.

## Ressourcen-Seiten

- Projects: an Claude-Projekte-UI orientiert, aber Buzz-Theme und Referenzkomposition nutzen.
- Library: an ChatGPT-Library orientiert.
- Scheduled: an ChatGPT/Claude orientiert; keine zweite Workflows-Seite.
- Plugins: wie ChatGPT-Pluginverwaltung; Installed/Enabled, Suche, Status und Management. Marketplace bleibt getrennt: Marketplace entdeckt/installiert, Plugins konfiguriert bereits verbundene Integrationen.

## Qualitätsregeln

- Verwende für Icons konsequent die im Repo vorhandene Icon-Library (vorzugsweise Lucide) oder echte Brand-Assets.
- Keine Mock-Icons, Emojis, ASCII-Symbole oder Buchstaben-Platzhalter.
- Textgrößen in Buzz nur über die bestehenden rem-basierten Tailwind-Tokens; keine neuen beliebigen px/rem-Textgrößen.
- Keine Daten-/Funktionsverluste in Buzz.
- Kein Reset oder Löschen fremder Änderungen.
- Neue größere Komponenten in `desktop/src/features/workspace/`; bestehende große Buzz-Dateien nicht über die File-Size-Grenzen aufblasen.

## Definition of Done

Die Arbeit ist erst fertig, wenn:

1. Home, Spaces, Sidebar, Agent-Bar, App-Bar, Chat/Canvas und Ressourcen im direkten Side-by-Side-Vergleich der 55777-Referenz entsprechen.
2. Der echte Galaxy-Orb sichtbar die Agent-Flächen ausfüllt und nicht als schwarzer Ring erscheint.
3. Profil, Channels, DMs, Communities und echter Buzz-Chat weiterhin funktionieren.
4. Home/Spaces funktioniert und die Ressourcen ihren Scope korrekt wechseln.
5. App-Bar und Chat/Canvas nur in Chat-Interfaces erscheinen.
6. Die wichtigsten Flows interaktiv funktionieren.
7. `cd desktop && pnpm typecheck`, `pnpm check`, frischer `pnpm build:e2e` und die relevanten Desktop-E2E-Tests bestehen.
8. Du Luc vor der Übergabe Screenshots desselben Viewports von Referenz und Implementierung nebeneinander zeigst und verbleibende Abweichungen offen benennst.

Bitte beginne mit einer kurzen Architekturanalyse und einem Inventar der aktuellen uncommitteten Änderungen. Ändere erst danach Code. Wenn du an irgendeiner Stelle nicht sicher bist, frage Luc vor der Implementierung.

---

Ende des Übergabeprompts.

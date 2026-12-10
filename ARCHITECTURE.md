# Pulsar Studio — Architecture

> Documento interno. No es material de cliente.
> Última actualización: mayo 2026

Este archivo separa **lo que es estable** (marca, stack, operativa) de **lo que es temporal** (placeholders, IDs pendientes, imágenes de stock que se reemplazarán).

Cuando un item temporal se sustituya por su valor real, mover su línea a la sección "Estable" correspondiente y borrarla de "Temporal".

**El sistema visual completo (paleta, tipografía, clases `ds-*`, patrones de composición) vive en [`STYLES.md`](./STYLES.md).** Este archivo solo cubre la arquitectura técnica.

---

## 1 — Marca y posicionamiento

### Estable (esto NO cambia)

- **Marca pública:** Pulsar Studio
- **Dominio:** `bypulsar.studio`
- **Posicionamiento:** estudio digital boutique para marcas wellness — running, yoga, gym, padel, outdoor
- **Equipo público:**
  - Alexandro Trujillo · Engineering — 8 años en Flutter & mobile. Arquitectura, apps, plataformas SaaS.
  - Ela Reyna · Creative direction — Branding, identidad visual, contenido.
- **Base:** Madrid · Mercado: España → LATAM

### Regla absoluta

> **Inercia** (entidad facturadora) NO aparece en NINGÚN material público:
> ni meta tags, ni copy, ni imágenes, ni assets de redes.
> **Única excepción aprobada:** la línea de copyright `© {year} Pulsar Studio · A brand of Inercia Studio LLC`
> (footer, hero y overlay del menú), alimentada por `brand.legalEntity` en `src/config.ts`,
> más la firma `a brand of Inercia Studio` bajo el wordmark del loader (`brand.legalBrand`).
> La política de privacidad de Cadence vive en `/cadence/legal`. El responsable del tratamiento sale de UN valor,
> `cadence.privacy.controller` en `src/config.ts` (hoy "Pulsar Studio"); si Alex decide que debe ser la entidad legal,
> se cambia ahí y es una excepción más a esta regla, aprobada explícitamente.

### Líneas de servicio (todas al mismo nivel)

1. Branding y dirección creativa
2. Web profesional
3. Apps móviles y MVPs (Flutter + Supabase)
4. AI assets (photo boost, event identity, video promo)
5. Shopify setup
6. **Cadence** — SaaS propio multi-tenant para comunidades wellness, web gestionada por chat. Es **una línea más**, no la empresa entera. Un cliente puede contratar el estudio sin Cadence.

---

## 2 — Stack y arquitectura

### Estable

| Capa | Tecnología | Versión | Rol |
|---|---|---|---|
| Framework | Astro | ^4.5 | SSR + content-driven |
| Lenguaje | TypeScript | ^5.4 | Strict (`astro/tsconfigs/strict`) |
| Estilos | Tailwind CSS | ^3.4 | + `@tailwindcss/typography` |
| Iconos | `astro-icon` + `@iconify-json/lucide` | ^1.1 | Line icons sin runtime |
| Smooth scroll | `lenis` | ^1.1 | Scroll global suave |
| Render | `output: "server"` + `@astrojs/node` standalone | — | SSR |
| Hosting | Firebase Hosting + `webframeworks` | — | Region `europe-west1` |

### Estructura de carpetas

```
src/
  components/      .astro reutilizables
  config.ts        single source of truth (brand, team, services, social)
  env.d.ts         types
  layouts/
    Layout.astro   SEO, fonts, Lenis init, GA4/Clarity gateados, IntroOverlay (`intro={false}` lo quita), ConsentBanner
  pages/
    index.astro    home — compone todas las secciones
    cadence/
      index.astro  /cadence — qué es Cadence, app + web, por invitación, soporte (URL de soporte de las stores)
      legal.astro  /cadence/legal — política de privacidad de la app y la web de Cadence (la abre la app en un navegador interno)
  styles/
    globals.css    body/html, [data-reveal], reduced-motion (importa ds.css)
    ds.css         design system — clases ds-* en @layer components
public/            assets estáticos
.github/workflows/
  ci-deploy.yml    CI (build en PR) + Deploy (push a main → Firebase)
ARCHITECTURE.md    este documento
STYLES.md          design system completo (tokens, ds-*, patrones)
CLAUDE.md          contexto para asistentes IA
```

---

## 3 — Sistema visual

> **El design system completo vive en [`STYLES.md`](./STYLES.md).** Incluye tokens de color/tipografía/spacing, todas las clases `ds-*` (botones, layouts, cards, headings), patrones de composición y la regla del 2 (cuándo promover utilidades a clases).

Resumen de alto nivel para arquitectura:

- **Paleta dark-default:** body `#0A0A0A`, fg `#F5F5F5`, cards elevadas `#141414`. White card explícito (`#FFFFFF`) en la sección Studio como contraste deliberado. Sin acento de color.
- **Marca pública:** wordmark lowercase (`pulsar`).
- **Tipografía:** Inter (display + body) + IBM Plex Sans (labels uppercase). Cargadas vía Google Fonts. Títulos de sección lowercase con punto final (`studio.`, `services.`).
- **Centralización:** todo lo visual repetible vive en `src/styles/ds.css` como clases `ds-*`. Los componentes componen, no apilan utilidades. Detalles en STYLES.md.
- **Smooth scroll:** Lenis. **Reveals on-mount:** CSS puro con `[data-reveal]` + `--reveal-delay`. **Animaciones pesadas:** ninguna librería JS de animación.

### Intro animation

Preloader full-screen monocromo dark, primera carga por sesión.

| Fase | t (s) | Qué pasa |
|---|---|---|
| 1 — Letras entran | 0 → 1.0 | `p-u-l-s-a-r` lowercase suben desde abajo, stagger 0.1s, 0.5s cada una |
| 2 — Hold | 1.0 → 2.5 | Wordmark `pulsar` estable; firma `a brand of Inercia Studio` aparece en fade (0.8 → 1.4) |
| 3 — Letras salen | 2.5 → 3.1 | Suben fuera, stagger reverso 0.05s; la firma se desvanece (2.5 → 2.9) |
| 4 — Overlay sube | 3.3 → 4.1 | Fondo negro se desliza arriba, revela home |
| 5 — Hero reveal | 4.1 → 5.0 | Hero hace fade-up con stagger por elemento |

CSS puro (`--i` + `animation-delay`), sin JS. Gateado por `sessionStorage["pulsar-intro-seen"]`. Respeta `prefers-reduced-motion: reduce`.

---

## 4 — Setup temporal (placeholders — NO son la versión final)

Esta sección lista todo lo que está como TODO. Cuando se reemplace por valor real, mover la línea a la sección estable correspondiente.

### IDs pendientes

- [ ] Firebase project IDs en `.firebaserc` (`TODO-pulsar-studio-staging`, `TODO-pulsar-studio-prod`)
- [ ] `FIREBASE_TOKEN` en GitHub Secrets — generar con `firebase login:ci`
- [ ] GA4 measurement ID (`G-XXXXXXXX`) en `src/config.ts → tracking.ga4Id`
- [ ] Microsoft Clarity project ID en `src/config.ts → tracking.clarityId`
- [ ] (Cuando se añada) ActiveCampaign IDs para newsletter inline

### Work — los proyectos vienen de Cadence

- [ ] Secret `CADENCE_READ_KEY` en GitHub (la read key del club `bypulsarstudio`): sin él el deploy falla a propósito, para no publicar la sección vacía.
- `/work`, `/work/<slug>` y la sección `work.` de la portada leen `GET /v1/public/orgs/bypulsarstudio/work[/<slug>]` en cada petición (`src/lib/cadence/client.ts`, con 60 s de memoria). Solo lectura; sin contenido de reserva: si Cadence no responde, la página lo dice (y `/work` contesta 503). La URL de la API y el club están en `src/config.ts → cadence.api`; `CADENCE_API_URL` / `CADENCE_ORG` los sobrescriben (pruebas en local).
- Los tipos de `src/lib/cadence/types.ts` son espejo a mano de `packages/db/src/work.ts` de Cadence.
- El `about` de cada proyecto llega por idioma (`data-localized`), no del diccionario; cae al inglés si falta.

### Quotes — cotizaciones privadas (`/quotes/<slug>`)

- Una cotización es una presentación del estudio hecha para un cliente: titular e introducción propios, los servicios que pidió cotizar (de `config.ts → services`, cada uno con una nota "para ti"), cómo trabajamos, proyectos, equipo y, al final, el botón que descarga el PDF con el precio. Solo se ve tras escribir un código de acceso.
- Una cotización puede traer sus propias secciones (`blocks`: `scope`, `feature`, `steps`, `schedule`, `list`; ver `QuoteBlock` en `store.ts`), escritas para ese cliente y en su idioma. Sustituyen a "what we'll build" y "how it moves"; proyectos, equipo y descarga siguen saliendo del sitio. Un `feature` puede llevar una imagen, un vídeo o una demo (`embed`: un HTML suelto que se muestra en un marco con `sandbox`, sin acceso a cookies ni a la página). Esos archivos están en Storage (`proposals/<slug>/assets/`) y solo salen por `/quotes/<slug>/a/<archivo>` con sesión.
- **Nada de una cotización vive en este repo** (es público): los textos, los códigos (solo su hash scrypt), las sesiones y los eventos están en Firestore, y el PDF en Firebase Storage (`proposals/<slug>/<versión>.pdf`). Todo se lee desde el servidor con `firebase-admin` y la cuenta de servicio de la función; el navegador nunca habla con Firebase y el PDF solo sale por `/quotes/<slug>/pdf` con sesión válida.
- Rutas: `/quotes/<slug>` (puerta `QuoteGate` o presentación `QuotePresentation`), `/quotes/<slug>/unlock` y `/quotes/<slug>/t` (POST JSON), `/quotes/<slug>/pdf`, `/quotes/<slug>/a/<archivo>`, `/quotes/api` (solo POST con la clave: publicar, crear/revocar códigos, archivar). No hay panel: se llama con `scripts/quote.mjs`.
- Un código por persona (`access.label`): así las métricas dicen quién abrió, cuánto leyó, hasta qué sección llegó, qué enlaces pulsó y si descargó el PDF. 10 intentos fallidos en 15 min bloquean el slug (`config.ts → proposals`). La puerta responde igual para un slug que no existe.
- `src/lib/proposals/viewer.client.js` mide el tiempo por sección (`[data-slide]`) y los clics. Si el visitante aceptó cookies, repite los eventos en GA4 (`quote_section`, `quote_end`, `quote_click`, `quote_work_click`, `quote_download`) con el slug y sin nombres: quién lee solo está en Firestore.
- La página se abre en el idioma de la cotización (`Layout lang=`), no en el guardado por el visitante.
- La cookie se llama `__session` porque Firebase Hosting solo reenvía esa. Los cuerpos van en JSON (el PDF, en base64): la función ya trae el body leído y Astro solo lo recompone bien como JSON.
- `proposals.adminKeyHash` es el SHA-256 de la clave de `/quotes/api` (256 bits al azar): puede estar en el repo; la clave no. Para rotarla: generar otra, cambiar el hash, desplegar.
- La cuenta con la que corre la función SSR necesita `roles/datastore.user` en el proyecto y `roles/storage.objectAdmin` en el bucket: los da el workflow `grant-quotes-store.yml` (una vez; usa `GCP_SA_KEY`).
- [ ] Firestore y Storage activados en `bypulsar-studio`, con reglas que nieguen todo a clientes (el servidor no pasa por las reglas).
- [ ] Confirmar el nombre del bucket en `proposals.bucket`.
- [ ] Cadence será el admin: crear cotizaciones y leer sus métricas allí; entonces `/quotes/api` y `scripts/quote.mjs` se quitan. Hasta entonces no hay panel en la web: los eventos se guardan en Firestore y las métricas se miran en GA4.
- En local: emuladores de Firestore y Storage (`FIRESTORE_EMULATOR_HOST`, `FIREBASE_STORAGE_EMULATOR_HOST`).

### Cadence — páginas públicas

- [ ] `cadence.privacy.controller` — "Pulsar Studio" o la entidad legal (decide Alex)
- [ ] `cadence.privacy.email` — `hello@bypulsar.studio` hasta confirmar el buzón que atiende peticiones de privacidad
- [ ] Texto del nivel gratuito de Gemini en `cadence.legal.ai.body.html` — cambia si Cadence pasa al nivel de pago
- Al cambiar la política: subir `cadence.privacy.version` y `updated`. La app vuelve a pedir permiso solo si cambian los proveedores de IA.

### Datos de contacto pendientes

En `src/config.ts → social`:

- [ ] `email` — sugerencia: `hello@bypulsar.studio`
- [ ] `instagram` — handle real
- [x] `calendly` — usando `https://calendly.com/inercia/30min` temporalmente. **TODO**: migrar a un slug `pulsar`/`bypulsar` cuando esté disponible para no exponer "inercia" en la URL pública del booking.

### Imágenes temporales

- Hero ya no lleva foto: usa un **blue cloud** (radial gradients + blur) + cursor parallax. Halo-style.
- Equipo (team cards en sección Team): placeholder con iniciales sobre gradient oscuro hasta tener fotos reales.
- Cadence section: bloque visual con la "C" gigante + frequency line. Sustituible por screenshot real cuando exista.
- [ ] Foto del equipo (cuando estén disponibles)
- [ ] Screenshot real de Cadence
- [ ] `public/og-image.png` 1200×630 (sin OG image todavía)

### Funcionalidad diferida (no en v1, planificada)

- [ ] Página `/projects` con portfolio real (cuando haya 3+ proyectos publicables)
- [ ] Newsletter inline (ActiveCampaign + Cloudflare Turnstile)
- [ ] Blog markdown (content collection + reading-time plugin)
- [x] Página legal — hecha para Cadence en `/cadence/legal`; una `/legal` del estudio solo si legalmente necesario
- [ ] OG image dinámica
- [ ] Custom cursor / parallax / video backgrounds (cuando haya assets)

### Navegador interno (app de Cadence)

- La app abre `/cadence/legal` y `/cadence` directamente: esas páginas pasan `intro={false}` (sin `IntroOverlay`, `intro-skip` desde el servidor).
- `?lang=es|en|fr` fuerza el idioma (gana a `localStorage["pulsar.lang"]` y lo guarda): el navegador interno no comparte el idioma elegido en Safari/Chrome.
- Header y footer apuntan a `/#services` etc. fuera de la home (`sectionHref` en `src/config.ts`).
- Las anclas de la política (`#who`, `#data`, `#ai`, `#rights`…) son estables: la app puede enlazar a una sección.

---

## 5 — Operativa

### Deploy

- Push a `main` → GitHub Actions → `firebase deploy --project prod`
- Pull requests → solo `npm run build` (no deploy)
- Concurrency lock para evitar deploys simultáneos
- Cada runner ejecuta `firebase experiments:enable webframeworks` antes del deploy (no se persiste; debe correr en cada job)

### Ramas

- `main` → producción
- `claude/*` o feature branches → desarrollo

### Comandos útiles

```bash
npm run dev       # Dev server (http://localhost:4321)
npm run build     # astro check && astro build (TS check + bundle SSR)
npm run preview   # Preview del build SSR
```

### Dolores conocidos heredados

- `firebase deploy` requiere `webframeworks` enabled en cada CI runner — ya añadido al workflow
- `astro check` bloquea el build si hay errores TS — instalar Astro plugin del editor para detectarlos pronto
- SSR cold starts ~1-2s tras inactividad. Si pasa a ser problema, evaluar `output: "static"`
- `dist/` está en `.gitignore` desde día 1 (corrige el dolor heredado del proyecto anterior)

---

## 6 — Consent y privacidad

### Estable

- Banner inferior con `localStorage["ba-consent"]`
- GA4 + Clarity cargan **solo tras "Aceptar"** (script tags con `type="text/plain"` + `data-consent-gated`, reactivados por JS al consent)
- Sin aceptación → cero requests de tracking
- Con aceptación, además de las páginas vistas, GA4 recibe `section_view` (cada `section[id]` que pasa por el centro de la pantalla) y `ui_click` (texto, destino y sección de cada enlace o botón pulsado). Lo que pasó antes de aceptar se envía en ese momento. Para verlos por sección o por enlace en GA4 hay que registrar `section`, `link_text` y `link_url` como dimensiones personalizadas.
- **Visitas en Cadence (Pulsar Analytics)**: aparte de GA4 y sin esperar al banner, cada página manda un aviso a Cadence (`POST …/v1/public/orgs/bypulsarstudio/visits`, `Layout.astro`), que cuenta las visitas del estudio como las de cualquier club: sin cookies, sin guardar la IP, sin robots. Se ven en la app de Cadence, pestaña Visits. Cada página dice qué es con `visit` (`home` en la portada, `page` por defecto) y `visit={null}` no cuenta: el 404 y las cotizaciones (`/quotes/*`), cuya ruta lleva el nombre de un cliente. Contrato: `docs/analytics.md` de Cadence.

### Pendiente

- [ ] Texto del banner — actual es genérico, refinar con tono de marca
- [ ] Si en el futuro hay aviso legal/cookies policy formal, añadir link en el banner

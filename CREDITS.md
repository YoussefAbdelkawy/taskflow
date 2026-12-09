# Credits

TaskFlow is built by the team on top of these open-source projects. Course policy: anything reused from outside the team is listed here with its licence.

| Project                                                                       | Used for                                                                                                                             | Licence     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| [Basecoat](https://github.com/hunvreus/basecoat) (`basecoat-css`)             | UI components (shadcn/ui in plain HTML) and their JavaScript: `public/vendor/basecoat.min.js`, `public/vendor/basecoat-chart.min.js` | MIT         |
| [Tailwind CSS](https://tailwindcss.com)                                       | Utility CSS; builds `public/css/app.css` from `src/styles/app.css`                                                                   | MIT         |
| [Lucide](https://lucide.dev) (`lucide-static`)                                | Icons: `public/vendor/lucide.svg`                                                                                                    | ISC         |
| [Geist and Geist Mono](https://vercel.com/font) (`@fontsource-variable/*`)    | Fonts: `public/css/files/`                                                                                                           | SIL OFL 1.1 |
| [Chart.js](https://www.chartjs.org)                                           | Charts on the Reports page: `public/vendor/chart.umd.min.js`                                                                         | MIT         |
| [Express](https://expressjs.com)                                              | Web server                                                                                                                           | MIT         |
| [swagger-ui-dist](https://github.com/swagger-api/swagger-ui)                  | API documentation page at `/api-docs`                                                                                                | Apache-2.0  |
| [Jest](https://jestjs.io) and [Supertest](https://github.com/ladjs/supertest) | Unit and integration tests                                                                                                           | MIT         |
| [Playwright](https://playwright.dev)                                          | End-to-end tests                                                                                                                     | Apache-2.0  |
| [k6](https://k6.io)                                                           | Load, stress, spike and soak tests in `tests/load/` (a separate tool, not bundled)                                                   | AGPL-3.0    |
| [Newman](https://github.com/postmanlabs/newman)                               | Runs the Postman collection as API regression tests                                                                                  | Apache-2.0  |
| [ESLint](https://eslint.org) and [Prettier](https://prettier.io)              | Code quality and formatting                                                                                                          | MIT         |

Visual direction informed by the Linear `DESIGN.md` in [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (MIT). No markup or code was copied from it.

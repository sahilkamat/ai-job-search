# careers-search - endpoint reference

Reconnaissance done 2026-11-15 with UA `Mozilla/5.0 (compatible; careers-search-cli/1.0)`.
All endpoints are public and unauthenticated JSON. Per-employer identifiers live
in `cli/src/companies.ts`.

## Workday (Citi, Deutsche Bank, Morgan Stanley, Barclays, Bank of America, BlackRock, State Street)

| | |
|---|---|
| Search | `POST https://{tenant}.{wd}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs` |
| Body | `{"appliedFacets":{},"limit":20,"offset":0,"searchText":"<query>"}` (limit > 20 is rejected) |
| Response | `total`, `jobPostings[]` with `title`, `externalPath` (`/job/<loc>/<slug>_<reqId>`), `locationsText`, `postedOn` ("Posted Today" / "Posted Yesterday" / "Posted N Days Ago" / "Posted 30+ Days Ago"), `bulletFields[0]` = req id |
| Detail | `GET https://{tenant}.{wd}.myworkdayjobs.com/wday/cxs/{tenant}/{site}{externalPath}` -> `jobPostingInfo`: `title`, `jobDescription` (HTML), `location`, `startDate` (ISO), `timeType`, `externalUrl` |
| Public URL | `https://{tenant}.{wd}.myworkdayjobs.com/en-US/{site}{externalPath}` |
| robots.txt | Citi: disallows only `/2/`, `/Citi_Early_Careers_Events_Site/`, `/refreshFacet/` (human pages). The `/wday/cxs/` feed is not disallowed. Fetch robots with `Accept: text/plain` (JSON Accept returns 406). |
| Query syntax | Quotes ignored (bare = quoted = reversed = 105 for "quantitative research"); `OR` broadens (547). |
| Quirks | Location facets need opaque IDs, so location is filtered client-side. No absolute date in search results. Probed and **not** on Workday (422 for guessed tenants): BNP Paribas, Société Générale, Amundi, Crédit Agricole CIB, AXA, UBS, Goldman Sachs, Lazard, Nomura, Macquarie, Jefferies, HSBC. Millennium (`mlp/wd5/mlpcareers`) returned 0 jobs; BNY and Two Sigma rejected the request (422/401). |

## Oracle Recruiting Cloud (JPMorganChase `jpmc.fa.oraclecloud.com` / `CX_1001`, Natixis `ekez.fa.em2.oraclecloud.com` / `CX`)

| | |
|---|---|
| Search | `GET https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber={site},keyword="<query>",limit=50,offset=0,sortBy=POSTING_DATES_DESC` |
| Response | `items[0].TotalJobsCount`, `items[0].requisitionList[]`: `Id`, `Title`, `PostedDate` (ISO date), `PostingEndDate`, `PrimaryLocation`, `secondaryLocations[].Name`, `ShortDescriptionStr` |
| Detail | `GET https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id="<id>",siteNumber={site}` -> `items[0]`: `ExternalDescriptionStr`, `ExternalResponsibilitiesStr`, `ExternalQualificationsStr` (HTML), `ExternalPostedStartDate`, `ExternalPostedEndDate` (deadline), `JobSchedule`, `ContractType` |
| Public URL | `https://{host}/hcmUI/CandidateExperience/en/sites/{site}/job/{Id}` |
| robots.txt | JPMorganChase: `/robots.txt` returns 403 "Blocked by WAF4SaaS", so unverifiable; the API itself answered 200. Natixis: 404 (no robots.txt). |
| Query syntax | CLI strips `"`, `,`, `;` (they break the finder string). `OR` is a literal word (59 vs 382 bare). Reversed word order changes the total slightly (347 vs 382). |
| Quirks | Some very old requisitions stay live (Natixis 2020). The JPMorgan UI shows "Apply Before" dates, but the API's `PostingEndDate` is often empty. |

## Eightfold (HSBC `portal.careers.hsbc.com`, domain `hsbc.com`)

| | |
|---|---|
| Search | `GET https://portal.careers.hsbc.com/api/apply/v2/jobs?domain=hsbc.com&query=<q>&location=<loc>&start=0&num=50&sort_by=timestamp` |
| Response | `count`, `positions[]`: `id`, `name`, `location`, `locations[]`, `t_create` / `t_update` (epoch seconds), `canonicalPositionUrl`, `job_description` (HTML, sometimes present in search) |
| Detail | `GET https://portal.careers.hsbc.com/api/apply/v2/jobs/{id}?domain=hsbc.com` -> same fields plus full `job_description` |
| Public URL | `canonicalPositionUrl` (e.g. `https://portal.careers.hsbc.com/careers/job/<id>`) |
| robots.txt | `Disallow: /` with explicit `Allow: /api/apply`, `/careers`. The endpoints used are allowed. |
| Query syntax | Double quotes narrow to the phrase (2 vs 16); single quotes ignored; `OR` broadens (60). |
| Quirks | Titles are sometimes double-entity-encoded (`&amp;amp;`); `cleanText` decodes until stable. `type` is the record source ("ATS"), not the employment type. Applying goes through SAP SuccessFactors (`career2.successfactors.eu`, company `hsbcholdin`), which shows the "Apply By" date. |

## Greenhouse (Jane Street `janestreet`, IMC `imc`, Squarepoint `squarepointcapital`, HRT `wehrtyou`, Jump `jumptrading`, Tower `towerresearchcapital`, DRW `drweng`, Flow Traders `flowtraders`, CFM `cfm`, Capstone `capstoneinvestmentadvisors`)

| | |
|---|---|
| Search | `GET https://boards-api.greenhouse.io/v1/boards/{board}/jobs` (whole board, no server-side search) |
| Response | `jobs[]`: `id`, `title`, `location.name`, `first_published`, `updated_at`, `absolute_url`, `departments[]`, `application_deadline` |
| Detail | `GET https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{id}` -> `content` (HTML, **entity-escaped**: `&lt;p&gt;`) |
| robots.txt | `boards-api.greenhouse.io`: only `Disallow: /embed/`. |
| Query syntax | Client-side: every query word must appear in title + department names. No quotes, no OR. |
| Quirks | Some firms' `absolute_url` points at their own site (`jumptrading.com/hr/job?gh_jid=`); `nativeIdFromUrl` reads `gh_jid`. Probed and **not** found on Greenhouse (404 or 0 jobs): Optiver (0), Qube, Brevan Howard, Citadel, Citadel Securities, Quadrature, XTX, GSA, Marshall Wace (0). Not on Lever either: CFM, QRT, Squarepoint, Optiver. |

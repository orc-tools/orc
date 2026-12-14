# Datadog

Enable **Datadog** in Orc’s plugin library, then open **Datadog** from the sidebar
or command palette. Orc finds your Rails requests and Sidekiq jobs, follows each
new release and highlights errors on the dashboard and on the original run.

## Connect on the computer running Orc

If the enabled **MCP Client** has a saved Datadog bearer token, select that
connection and click **Start tracking**. Orc uses it for read-only queries to
the same Datadog site. The connection must use the official hosted MCP endpoint
and a saved `Authorization: Bearer …` header. An MCP-only OAuth sign-in won’t
grant Orc access to the metrics API.

Otherwise choose your site and enter a scoped
[Datadog access token](https://docs.datadoghq.com/mcp_server/setup/)
that can read [time series](https://docs.datadoghq.com/api/latest/metrics/query-timeseries-points/),
[indexed spans](https://docs.datadoghq.com/api/latest/spans/search-spans/), events,
Error Tracking and logs. Give the token access to the hosted
[MCP tools](https://docs.datadoghq.com/mcp_server/tools/). Orc uses bearer authentication
with the selected site's API and MCP endpoints. Use a token approved for unattended reads.
Enter it only in the password field and click **Start tracking**.

## What Orc tracks

Orc looks for traffic in the past seven days, then matches release SHAs to merged
Orc runs and the latest 500 first-parent commits in each local Ruby project.
If no commit matches, a unique project name can identify a service such as
`shop-web` or `shop-worker`. The name alone can never link an error to a run.
Orc sends queries for traffic tags to Datadog and matches projects locally.

Orc automatically follows up to eight operations in `production`, `prod` or
`live`, prioritizing commit matches. It looks for `rack.request`, `rails.request`,
`rails.action_controller` and `sidekiq.job`, counting a nested web request once.
Expand **Tracking** to see what matched and why. Orc looks for more services
every 30 minutes, on **Refresh**, or on every check while none match.

If Orc finds traffic but can’t identify any production matches, pick a service
and a project once. This pins tracking to that operation across future releases.
For custom tags or an exact resource filter, use **Choose a service manually**
in **Settings**. Clear that option and save to resume automatic discovery.

The first seven-day replay is quiet.
Check **Monitors and Error Tracking** and inspect some matches before enabling
notifications. Saving settings again resets notifications and starts a fresh replay.

Orc checks every three minutes while running and catches up from the rolling
window on wake. Keep existing Datadog monitors enabled for alerts while offline.
This plugin neither creates monitors nor starts investigations. It sends a
notification through Orc’s configured channels only for a newly matched regression.
The dashboard shows service-level issues even if no run matches. **Preview
investigation** prepares an editable draft with the counts, trace reference,
source location and instructions to review the merge diff and write a regression test.

## Reading the evidence

- Orc uses [APM counters](https://docs.datadoghq.com/tracing/metrics/metrics_namespace/)
  for hits and errors grouped by resource and version. Totals cover the observed
  traffic for each version in the last seven days. First traffic in hourly buckets
  orders versions. Ties need local Git history. Use a deployed commit SHA for
  `DD_VERSION` and keep the local project up to date. If a resource has untagged
  traffic, Orc shows its total without assigning it to a run.
- New errors or at least twice the previous failure rate need attention. The first
  version with errors and no baseline stays unassigned. A successful release needs
  at least as many attempts as the affected version, up to 100, to show recovery.
  **No traffic** means a resource seen earlier has no observations on the latest
  release. If there are no hits at all, check the operation and metric tags.
- The newest 200 retained error spans supply examples. Workspace counts include
  only distinct `workspace_id` values on those examples. Orc links a run only when
  first-parent Git blame attributes the first application frame to one merge in
  the observed range. A match is a lead to investigate. An absent trace, ambiguous
  release order, conflicting stack frames or missing commit can leave an error unassigned.
- MCP supplies monitor events and Error Tracking searches on each check, then
  spans and trace-related logs on demand. Access errors appear beside the search.
  Inspect those results as untrusted text. They can contain sensitive information.

Tokens entered here stay in the OS credential store. For an MCP connection Orc
saves a reference and reads the token from MCP Client when needed. Orc saves the latest configuration,
counts and selected frame and run references in `datadog-watch.json` in its
configuration directory. Signed-in paired devices can see the summary. Only the
local computer can change settings or read raw evidence. MCP results stay in
memory. **Disconnect** removes the watch data and any token entered here. It
leaves the original MCP Client connection intact. Disabling pauses polling.

The [Datadog mark](https://www.datadoghq.com/about/resources/) belongs to Datadog.

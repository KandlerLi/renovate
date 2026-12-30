# renovate

Self-hosted [Renovate](https://docs.renovatebot.com/) for every
KandlerLi repository (tracker #42). It opens update PRs; merging stays
manual, through each repo's own CI and review.
Every PR is assigned to KandlerLi and requests a review from
KandlerLi, which triggers GitHub's notification and puts it in the
/pulls inbox.

- `config.js` is the only config: target repos, their time windows,
  limits, grouping and the custom managers. Target repos need no
  `renovate.json`.
- `.github/workflows/renovate.yml` runs it at 00:17 and 02:17 UTC on a
  GitHub-hosted runner. It reads the GitHub App's credentials from
  Secrets Manager (`renovate/github-app`) through this repo's AWS apply
  role and mints a short-lived installation token; no Actions secret
  holds them.

## Load

Renovate itself never touches the homeserver, but each PR it opens runs
that repo's CI, much of it on the self-hosted runners. So:

- Each repo has its weekday; the window is 00:00-05:59 Berlin time, and
  at most two repos with self-hosted CI share a night (`slots` in
  `config.js`). The workflow is set to start hourly, but GitHub starts it
  only every ~4-6 hours, hence the wide window. Outside a repo's window
  Renovate only checks and opens nothing.
- At most one new PR per repo and hour, three open per repo.
- Minor, patch and digest updates come as one `non-major` PR per repo;
  majors and k3s come alone.
- Lockfile maintenance (Terraform providers within their constraints)
  runs monthly, on a different day per repo.
- New releases wait three days before Renovate offers them.

## What it updates

Built-in managers: Terraform providers and modules,
`.terraform.lock.hcl`, GitHub Actions SHAs, reusable-workflow tags,
Dockerfiles, pip, Go modules. Custom regex managers: digest-pinned image
strings in `.tf`/`.tfvars` and in workflow matrices, the Ansible
`*_image_name/_tag/_digest` triples, `k3s_node_version`,
`k3s_node_terraform_version`, the Docker packages in home-infra's `docker`
role (`deb` datasource against Docker's apt repository for trixie, one
grouped `Docker CE packages` PR), the Alloy package in its `monitoring`
role (`deb` too, Grafana's repository), the Debian snapshot timestamp in
home-infra's `debian_snapshot` role, and this repo's own `RENOVATE_VERSION`.

The Debian snapshot uses a custom datasource on
`snapshot.debian.org/mr/timestamp/` (the newest 60 timestamps, with
release times derived from the timestamp itself, so the three-day wait
applies). It is proposed once a month, in the nights of the 1st to 7th,
and an open PR isn't moved to newer snapshots in between
(`updateNotScheduled: false`).

Own images are proposed at Renovate's next run, outside any time window
and without the three-day wait. `ghcr.io/kandlerli/claude-code` is pinned
as `:main@sha256:…`, so every build on `main` becomes a digest PR.
`ghcr.io/kandlerli/tickbook` is pinned to its release, `:1.0.1@sha256:…`:
Renovate proposes only `X.Y.Z` tags (`allowedVersions`), so a new version
reaches k3s only once it is released. They are public, so Renovate reads them
without credentials.

Not covered on purpose: this account's own `kandlerli/fritzbox` provider, Nextcloud AIO (`:latest`, updates itself), and
version/checksum pairs such as `TERRAFORM_VERSION` in the CI
Dockerfiles, which Renovate can't keep consistent.

## Release age and container images

`minimumReleaseAge` waits 3 days before proposing a release. Renovate's
default `minimumReleaseAgeBehaviour=timestamp-required` treats a release
without a timestamp as never old enough, and only Docker Hub supplies
timestamps, digest updates and GHCR or Quay tags never have one. So those
updates were held indefinitely and silently: the 2026-11-02 security scan
found CRITICALs in images months behind (tracker #54). Some Docker Hub
images (Grafana, nginx-unprivileged) were held the same way, though the
Hub API has timestamps for them; why is unverified. Docker images now
use `timestamp-optional`: they keep the age check where a timestamp exists
and skip it where none does. So do apt packages (`deb`), whose
repositories carry no timestamps at all. npm, PyPI, Actions and Terraform providers
stay on the strict default.

## Repos rolled out by hand

PRs for `rolledOutByHand` in `config.js` get a note that the update needs a
manual rollout after merging. Nothing checks that it happened.

## Checking a run

*Actions → Renovate → Run workflow*, `log_level: debug` for details
such as GitHub API errors. Adding `dryRun: "full"` to `config.js`
makes runs log what they would do without touching any repo.

## Adding a repo

Add a `slots` entry on a quiet weekday, and add the repo to the App's
installation (*Settings → GitHub Apps → kandlerli-renovate →
Configure*).

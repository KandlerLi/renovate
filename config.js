// Global Renovate config for every KandlerLi repo: see README.

// [repo, weekday (0 = Sunday), lockfile day of month]. One window, 00:00-05:59 Berlin: GitHub starts the
// hourly workflow only every ~4-6 h, so narrower windows were missed (tracker #44). At most two
// self-hosted-CI repos share a night (tracker #12).
const slots = [
  ["k3s-apps", 1, 1],
  ["stalwart-config", 1, 17],
  ["home-infra", 2, 2],
  ["dyndns", 3, 3],
  ["website", 3, 4],
  ["aws-budget", 4, 5],
  ["homeserver-health-check", 4, 6],
  ["ses-relay", 5, 7],
  ["secrets-manager", 5, 8],
  // GitHub-hosted CI only.
  ["repo-infra", 6, 9],
  ["terraform-state", 6, 10],
  ["k3s-bootstrap", 6, 11],
  ["gha-common", 6, 12],
  ["terraform-provider-fritzbox", 0, 13],
  ["fritzbox", 0, 14],
  ["home-infra-docs", 0, 15],
  ["renovate", 0, 16],
  ["tickbook", 0, 18],
];

const repo = (name) => `KandlerLi/${name}`;

// Rolled out by hand after merging; their PRs say so.
const rolledOutByHand = ["home-infra", "k3s-bootstrap", "terraform-state", "repo-infra", "fritzbox"];

module.exports = {
  platform: "github",
  repositories: slots.map(([name]) => repo(name)),
  onboarding: false,
  requireConfig: "optional",
  dependencyDashboard: { enabled: false },
  // Commits through the API, so GitHub signs them.
  platformCommit: "enabled",
  timezone: "Europe/Berlin",
  extends: ["config:recommended"],

  // Off: one run per weekly window allowed only one PR per repo and week (tracker #54); prConcurrentLimit still caps.
  prHourlyLimit: 0,
  prConcurrentLimit: 3,
  minimumReleaseAge: "3 days",
  lockFileMaintenance: { enabled: true },
  // Without these GitHub notifies nobody about the App's PRs; review requests also land in the /pulls inbox.
  assignees: ["KandlerLi"],
  reviewers: ["KandlerLi"],

  customDatasources: {
    // snapshot.debian.org lists ~25,000 timestamps; the newest 60 (about two weeks) are enough to pick from.
    "debian-snapshot": {
      defaultRegistryUrlTemplate: "https://snapshot.debian.org/mr/timestamp/",
      transformTemplates: [
        '{"releases": [$filter(result.debian, function($v, $i, $a) { $i >= $count($a) - 60 }).{"version": $, "releaseTimestamp": $fromMillis($toMillis($, "[Y0001][M01][D01]T[H01][m01][s01]Z"))}]}',
      ],
    },
  },

  customManagers: [
    {
      // Digest-pinned image refs in Terraform, scripts, k3s-apps' Argo CD manifests and the security-scan matrices.
      customType: "regex",
      managerFilePatterns: ["/\\.tf$/", "/\\.tfvars$/", "/^argocd/.+\\.ya?ml$/", "/^scripts/.+\\.sh$/", "/^\\.github/workflows/[^/]+\\.ya?ml$/"],
      matchStrings: [
        "(?<depName>[a-z0-9][a-z0-9./_-]*):(?<currentValue>[A-Za-z0-9][A-Za-z0-9._-]*)@(?<currentDigest>sha256:[a-f0-9]{64})",
      ],
      datasourceTemplate: "docker",
    },
    {
      // Ansible keeps name, tag and digest in three variables.
      customType: "regex",
      managerFilePatterns: ["/^ansible/roles/[^/]+/defaults/main\\.yml$/"],
      matchStrings: [
        "_image_name: (?<depName>\\S+)\\n\\S+_image_tag: (?<currentValue>\\S+)\\n\\S+_image_digest: >-\\n\\s+(?<currentDigest>sha256:[a-f0-9]{64})",
      ],
      datasourceTemplate: "docker",
    },
    {
      customType: "regex",
      managerFilePatterns: ["/^ansible/roles/k3s_node/defaults/main\\.yml$/"],
      matchStrings: ["k3s_node_version: (?<currentValue>\\S+)"],
      depNameTemplate: "k3s-io/k3s",
      datasourceTemplate: "github-releases",
      versioningTemplate: "regex:^v(?<major>\\d+)\\.(?<minor>\\d+)\\.(?<patch>\\d+)\\+k3s(?<build>\\d+)$",
    },
    {
      customType: "regex",
      managerFilePatterns: ["/^ansible/roles/k3s_node/defaults/main\\.yml$/"],
      matchStrings: ['k3s_node_terraform_version: "(?<currentValue>[^"]+)"'],
      depNameTemplate: "hashicorp/terraform",
      datasourceTemplate: "github-releases",
      extractVersionTemplate: "^v(?<version>.+)$",
    },
    {
      // home-infra's docker role: exact Docker package versions from Docker's own apt repository.
      customType: "regex",
      managerFilePatterns: ["/^ansible/roles/docker/defaults/main\\.yml$/"],
      matchStrings: ['\\n  (?<depName>[a-z0-9.+-]+): "(?<currentValue>[^"]+~debian[^"]*)"'],
      datasourceTemplate: "deb",
      registryUrlTemplate: "https://download.docker.com/linux/debian?suite=trixie&components=stable&binaryArch=amd64",
    },
    {
      // home-infra's monitoring role: the exact Alloy version from Grafana's apt repository.
      customType: "regex",
      managerFilePatterns: ["/^ansible/roles/monitoring/defaults/main\\.yml$/"],
      matchStrings: ['monitoring_alloy_version: "(?<currentValue>[^"]+)"'],
      depNameTemplate: "alloy",
      datasourceTemplate: "deb",
      registryUrlTemplate: "https://apt.grafana.com?suite=stable&components=main&binaryArch=amd64",
    },
    {
      // home-infra's debian_snapshot role: the snapshot.debian.org timestamp for trixie and trixie-updates.
      customType: "regex",
      managerFilePatterns: ["/^ansible/roles/debian_snapshot/defaults/main\\.yml$/"],
      matchStrings: ["debian_snapshot_timestamp: (?<currentValue>\\d{8}T\\d{6}Z)"],
      depNameTemplate: "debian-snapshot",
      datasourceTemplate: "custom.debian-snapshot",
      // Every day is a "major" step, so it never lands in the non-major group.
      versioningTemplate: "regex:^(?<major>\\d{8})T(?<minor>\\d{6})Z$",
    },
    {
      // ARG pins marked "# renovate: datasource=… depName=…" in Dockerfiles (k3s-apps' claude-code CLI).
      customType: "regex",
      managerFilePatterns: ["/(^|/)Dockerfile$/"],
      matchStrings: [
        "# renovate: datasource=(?<datasource>\\S+) depName=(?<depName>\\S+)\\nARG \\w+=(?<currentValue>\\S+)",
      ],
    },
    {
      // This repo's own Renovate pin, in both workflows.
      customType: "regex",
      managerFilePatterns: ["/^\\.github/workflows/[^/]+\\.ya?ml$/"],
      matchStrings: ["RENOVATE_VERSION: (?<currentValue>\\S+)"],
      depNameTemplate: "renovate",
      datasourceTemplate: "npm",
    },
  ],

  packageRules: [
    // GHCR, Quay, digests and apt repositories have no release timestamps, so timestamp-required holds them forever: see README.
    { matchDatasources: ["docker", "deb"], minimumReleaseAgeBehaviour: "timestamp-optional" },
    // The regex manager above owns Terraform's image strings.
    { matchManagers: ["terraform"], matchDatasources: ["docker"], enabled: false },
    // Built from terraform-provider-fritzbox and not in any registry; bumped by hand.
    { matchPackageNames: ["kandlerli/fritzbox"], enabled: false },
    // One PR per repo for everything below a major; k3s always on its own, it upgrades the cluster, own images and the Claude Code CLI too.
    {
      matchUpdateTypes: ["minor", "patch", "digest", "pinDigest"],
      matchDepNames: ["!k3s-io/k3s", "!ghcr.io/kandlerli/**", "!@anthropic-ai/claude-code"],
      groupName: "non-major",
    },
    // The Docker packages move together, apart from the image updates: their rollout restarts every container on the host.
    {
      matchDatasources: ["deb"],
      matchDepNames: ["!alloy"],
      groupName: "Docker CE packages",
      prBodyNotes: [
        "> [!WARNING]\n> Docker package update: `scripts/roll-out.sh apply` upgrades the Docker daemon and restarts every container on the homeserver.",
      ],
    },
    ...slots.map(([name, weekday]) => ({
      matchRepositories: [repo(name)],
      schedule: [`* 0-5 * * ${weekday}`],
    })),
    // Own images: a fresh build should be pinned right away, without waiting.
    {
      matchDepNames: ["ghcr.io/kandlerli/**"],
      schedule: ["at any time"],
      minimumReleaseAge: null,
    },
    // Monthly, and no rebasing onto newer snapshots in between: a fresh timestamp every run would make the PR a moving target.
    {
      matchDepNames: ["debian-snapshot"],
      groupName: "Debian snapshot",
      schedule: ["* 0-5 1-7 * *"],
      updateNotScheduled: false,
      prBodyNotes: [
        "> [!WARNING]\n> Debian snapshot bump: `scripts/debian-snapshot-diff.sh <new timestamp>` lists what it upgrades. After merging, `scripts/roll-out.sh apply` and `scripts/roll-out-k3s.sh apply` run `apt full-upgrade` on the homeserver and every k3s VM; kernel and libc updates take effect at the next reboot.",
      ],
    },
    // tickbook is deployed by release: only X.Y.Z tags, not 1, 1.0, latest, main or commit SHAs.
    { matchDepNames: ["ghcr.io/kandlerli/tickbook"], allowedVersions: "/^\\d+\\.\\d+\\.\\d+$/" },
    ...slots.map(([name, , day]) => ({
      matchRepositories: [repo(name)],
      matchUpdateTypes: ["lockFileMaintenance"],
      schedule: [`* 0-5 ${day} * *`],
    })),
    {
      matchRepositories: rolledOutByHand.map(repo),
      prBodyNotes: [
        "> [!NOTE]\n> This repository is rolled out by hand: after merging, run its rollout.",
      ],
    },
    // New CLI versions can add tools the managed settings don't deny yet (ADR 0038).
    {
      matchDepNames: ["@anthropic-ai/claude-code"],
      prBodyNotes: [
        "> [!WARNING]\n> Claude Code CLI bump: run the refusal tests in `argocd/claude-code/README.md` with the new version before merging.",
      ],
    },
    // The new major's entrypoint refuses an old data directory: k3s-apps #238, reverted in #240.
    {
      matchDepNames: ["postgres"],
      matchUpdateTypes: ["major"],
      prBodyNotes: [
        "> [!WARNING]\n> Major PostgreSQL update: every persistent database (not `emptyDir`) needs `pg_upgrade` or a dump/restore before merging, otherwise the postgres container crash-loops on the old data directory.",
      ],
    },
  ],
};

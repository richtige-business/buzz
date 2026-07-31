# Repository path map

The Cortex contains a repository registry at
`brains/products-brain/repository-registry/`. Knowledge documents stay in the
Cortex; physical working trees live under the roots below.

| Repository | Canonical path | Lifecycle |
| --- | --- | --- |
| Buzz / Deins runtime | `/Users/lucrobuste/Deins/runtime` | active |
| AgentForge onboarding | `/Users/lucrobuste/Code/agentforge-onboarding` | active |
| Agents Connect | `/Users/lucrobuste/Code/agents-connect` | active |
| AWP Connect frontend move | `/Users/lucrobuste/Code/awp-connect-frontend-move` | active |
| AWP Connect registry trust | `/Users/lucrobuste/Code/awp-connect-registry-trust` | active |
| AWP Connect | `/Users/lucrobuste/Code/awp-connect` | active |
| Bewerbungsagent | `/Users/lucrobuste/Code/bewerbungsagent` | active |
| Big Brain DB | `/Users/lucrobuste/Code/big-brain-db` | active |
| Bonafide Pitch | `/Users/lucrobuste/Code/bonafide-pitch` | active |
| Connect CRM | `/Users/lucrobuste/Code/connect-crm` | active |
| HMRL deck | `/Users/lucrobuste/Code/hmrl-deck` | active |
| Leadgen | `/Users/lucrobuste/Code/leadgen` | active |
| Private inference GPU clusters | `/Users/lucrobuste/Code/private-inference-network/gpu-clusters` | active |
| YouTube to Skill | `/Users/lucrobuste/Code/yt-to-skill` | active |
| Website | `/Users/lucrobuste/Code/website` | active |
| Agent Workspace | `/Users/lucrobuste/Code/legacy/agent-workspace` | legacy, reference-only |
| Big Brain | `/Users/lucrobuste/Code/legacy/big-brain` | legacy, rollback archive |

`/Users/lucrobuste/Desktop/Code` is a convenience symlink to
`/Users/lucrobuste/Code`. All 17 registry paths resolve. Big Brain remains
physically at `/Users/lucrobuste/Desktop/big-brain` as a non-authoritative
rollback archive because macOS File Provider refused an atomic directory
rename; `/Users/lucrobuste/Code/legacy/big-brain` links to it.

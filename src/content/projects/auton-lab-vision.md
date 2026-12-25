---
title: "DARPA Triage Challenge"
image: "./auton-lab-vision.png"
alt: "Auton Lab Logo"
summary: "Triaging casualties from drone images with self-supervised vision transformers."
role: "Research Intern"
dateRange: "CMU Auton Lab"
organization: "Auton Lab, Carnegie Mellon University"
location: "Pittsburgh, PA"
period: "Jan. 2026 – Nov. 2026"
techStack: ["Python", "PyTorch", "Hugging Face", "Docker"]
order: 2
cover: "./covers/auton-lab-vision.jpg"
headline: "Medical triage from drone images."
hook: "Our team's drones look over a disaster scene, and a vision model estimates how badly each person is hurt. I researched vision transformers for that step and got our DINOv3 model running in the triage pipeline."
stat:
  value: "3rd place"
  label: "overall at the DARPA Triage Challenge finals"
---

Our team placed 3rd overall at the DARPA Triage Challenge finals. I researched how well vision transformers can triage casualties from UAV images, and got our DINOv3 model running inside the triage pipeline as a Docker inference server.

I also built a Bayesian network that fuses multiple observations into an injury estimate, with an influence diagram that picks the decisions that maximize the competition score. In Monte Carlo simulations, it scored 13% higher than the vision model alone, and we ran it at the finals.

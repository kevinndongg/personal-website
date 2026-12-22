---
title: "DARPA Triage Challenge"
image: "./auton-lab-vision.png"
alt: "Auton Lab Logo"
summary: "3rd place in medical triage AI, using self-supervised vision transformers."
role: "Research Intern"
dateRange: "CMU Auton Lab"
organization: "Auton Lab, Carnegie Mellon University"
cardBrand: "DARPA Triage Challenge"
cardTitle: ""
location: "Pittsburgh, PA"
period: "Jan. 2026 – Nov. 2026"
techStack: ["Python", "PyTorch", "Hugging Face", "Docker"]
animation: "auton-lab-bounding-boxes"
order: 1
---

Our team placed 3rd for medical triage AI in the DARPA Triage Challenge. I researched how well vision transformers can triage casualties from UAV images, and got our DINOv3 model running inside the triage pipeline as a Docker inference server.

I also prototyped a Bayesian network that fuses multiple observations into an injury estimate. An influence diagram then picks the decisions that maximize the competition score. In Monte Carlo sims, this beat the standalone model by 13%.

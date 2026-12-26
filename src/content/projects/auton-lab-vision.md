---
title: "DARPA Triage Challenge"
image: "./auton-lab-vision.png"
alt: "Auton Lab Logo"
summary: "Triaging casualties from drone images with self-supervised vision transformers."
role: "Research Intern"
dateRange: "CMU Auton Lab"
organization: "Auton Lab, Carnegie Mellon University"
advisor: "Chi-En Teh"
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
compare:
  - labels: ["Full image", "Cropped"]
    measures:
      - name: "Spotting medics"
        before: 0.68
        after: 0.92
    caption: "Macro F1 on held-out images"
    section: "Validation"
---

Our team placed 3rd overall at the DARPA Triage Challenge finals, where drones and ground vehicles assess casualties in a simulated disaster. I researched how well vision transformers can triage casualties from their images.

## Vision model

I trained a small classifier on frozen DINOv3 features for each triage question, such as whether a person is standing or missing a limb. I also calibrated its confidence scores for our Bayesian network, and got the model running inside the triage pipeline as a Docker inference server. It takes about 59 ms per image on an RTX 2080, and matched the accuracy of Cosmos, a vision-language model, at classifying motor alertness with 44 times the throughput.

## Validation

When I masked out the casualty in a test image, the classifier's answer barely changed, which suggested it was relying on the background. Cropping each image to the person improved its scores on every question, and raised macro F1 for spotting medics from 0.68 to 0.92. I also found near-duplicate images in both the training and validation sets, and keeping related images together lowered the measured accuracy by 12 points.

## Bayesian network

I prototyped a Bayesian network that fuses multiple observations into an injury estimate, with an influence diagram that picks the decisions that maximize the competition score. In Monte Carlo simulations, the prototype scored 13% higher than the vision model alone. The team then built and integrated the full version, which was deployed at the finals.

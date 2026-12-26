---
title: "UAV Safe Landing Research"
summary: "Comparing transformer and CNN object detectors for drone delivery landings."
role: "Research Intern"
dateRange: "Research Project"
organization: "George Washington University"
location: "Washington, DC"
period: "June 2024 – Sept. 2024"
techStack: ["OpenCV", "Python", "numpy", "PyTorch", "Ultralytics"]
links:
  paper: "https://arc.aiaa.org/doi/abs/10.2514/6.2025-3521"
order: 5
cover: "./covers/uav-obstacle-detection.jpg"
headline: "Transformer or CNN for drone landings?"
hook: "Delivery drones need to spot people, cars and bikes before they land. We tested whether a transformer does that better than a CNN, and found it was more accurate but over 6× slower."
stat:
  value: "Published"
  label: "at the AIAA Aviation Forum"
---

*Transformer or CNN? Benchmarking Real-Time Detection Transformer and YOLOv8 for Small UAS Autonomous Landing*

Delivery drones need to detect people, cars and bikes around a landing site, quickly and accurately. Our paper, published at the AIAA Aviation Forum, compares two kinds of detectors for the job.

On the VisDrone aerial dataset, the transformer (RT-DETR) was more accurate than the CNN (YOLOv8), at 0.53 vs. 0.49 mAP@0.5, but over 6× slower per frame. I fine-tuned RT-DETR and ran the benchmark.

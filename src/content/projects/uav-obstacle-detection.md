---
title: "UAV Safe Landing Research"
cover: "./covers/uav-obstacle-detection.jpg"
summary: "Co-authored an AIAA paper on safe drone landings, comparing RT-DETR and YOLOv8 for detecting people, cars and bikes."
role: "Research Intern"
dateRange: "Research Project"
organization: "George Washington University"
location: "Washington, DC"
period: "June 2024 – Sept. 2024"
techStack: ["OpenCV", "Python", "numpy", "PyTorch", "Ultralytics"]
links:
  paper: "https://arc.aiaa.org/doi/abs/10.2514/6.2025-3521"
animation: "uav-radar-sweep"
order: 5
---

I co-authored an AIAA Aviation Forum paper on helping delivery drones land safely by detecting people, cars and bikes around the landing site.

I fine-tuned RT-DETR, a transformer-based detector, and benchmarked it against YOLOv8 on the VisDrone aerial dataset. RT-DETR was more accurate (0.53 vs. 0.49 mAP@0.5) but over 6× slower per frame.

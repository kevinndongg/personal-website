---
title: "UAV Safe Landing Research"
summary: "Transformer vs. CNN object detection for drone delivery landings, published at the AIAA Aviation Forum."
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
headline: "Object detection for drone landings."
hook: "I fine-tuned RT-DETR, a transformer-based detector, and compared it with YOLOv8, a CNN, on spotting people, cars and bikes in aerial images. I co-authored a paper on the results."
stat:
  value: "0.53 vs. 0.49"
  label: "mAP@0.5, RT-DETR against YOLOv8"
---

I co-authored an AIAA Aviation Forum paper on helping delivery drones land safely by detecting people, cars and bikes around the landing site.

I fine-tuned RT-DETR, a transformer-based detector, and benchmarked it against YOLOv8 on the VisDrone aerial dataset. RT-DETR was more accurate (0.53 vs. 0.49 mAP@0.5) but over 6× slower per frame.

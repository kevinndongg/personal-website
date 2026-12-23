---
title: "Carnegie Mellon Racing"
image: "./CMR_Logo.png"
alt: "CMR logo"
summary: "Localization and path planning for an autonomous racecar."
role: "Localization Lead, path planning software"
dateRange: "Carnegie Mellon University"
organization: "Carnegie Mellon Racing (Autonomous Formula Racing)"
period: "Sept. 2025 – Present"
techStack: ["C++", "Python", "Docker", "ROS 2"]
order: 1
cover: "./covers/cmu-racing.jpg"
headline: "A driverless racecar."
hook: "I lead the localization subteam for Carnegie Mellon's student-built racecar. We write the software that estimates where the car is on the track."
stat:
  value: "2nd"
  label: "in driverless at FSAE Michigan 2026"
media:
  - type: video
    src: "/media/cmr/skidpad-run.mp4"
    poster: "/media/cmr/skidpad-run.jpg"
    width: 1280
    height: 720
    alt: "The autonomous racecar driving a figure-eight skidpad course marked with cones"
    caption: "A full autonomous skidpad run."
  - type: video
    src: "/media/cmr/skidpad-foxglove.mp4"
    poster: "/media/cmr/skidpad-foxglove.jpg"
    width: 2448
    height: 1440
    alt: "A Foxglove window showing the car's position and the skidpad cones during the run"
    caption: "The same run in Foxglove, which I used to check localization against recorded data."
---

I lead the localization subteam for CMU's driverless FSAE car, where I've onboarded 10+ new members and manage the projects around our localization stack.

In my first season, I built an Extended Kalman Filter that fuses LiDAR and camera detections with IMU velocity readings for real-time state estimation, running on the car at up to 10 m/s. I also wrote a simulator for testing racing lines, where minimum-curvature optimization cut simulated lap times by 20%. We finished the season 2nd in driverless and 4th overall at FSAE Michigan 2026.

Since then, I've built a tool that benchmarks our localization and association methods against RTK GPS ground truth. This tool enabled me to reduce position RMSE by 40% (0.64m -> 0.37m), and reduce heading RMSE by 80% (6.8 deg -> 1.2 deg) by tracing the error to a negated IMU point-of-interest. I've also developed Joint Compatibility Branch and Bound (JCBB) data association, which cut localization RMSE by 15% over Iterative Closest Point (ICP) association. I'm now leading development of our online factor-graph SLAM pipeline (iSAM2).

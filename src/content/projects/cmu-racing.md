---
title: "Carnegie Mellon Racing"
image: "./CMR_Logo.png"
alt: "CMR logo"
summary: "Localization and path planning for an autonomous racecar."
role: "Localization Lead, path planning software"
dateRange: "Carnegie Mellon University"
period: "Sept. 2025 – Present"
techStack: ["C++", "Python", "Docker", "ROS 2"]
order: 1
cover: "./covers/cmu-racing.jpg"
lap: true
headline: "A driverless racecar."
hook: "I work on path planning and lead the localization subteam for Carnegie Mellon's student-built racecar. We write the software that estimates where the car is on the track."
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
    section: "My first season"
  - type: video
    src: "/media/cmr/skidpad-foxglove.mp4"
    poster: "/media/cmr/skidpad-foxglove.jpg"
    width: 2448
    height: 1440
    alt: "A Foxglove window showing the car's position and the skidpad cones during the run"
    caption: "The same run in Foxglove, which I used to check localization against recorded data."
    section: "My first season"
compare:
  - measures:
      - name: "Position error"
        before: 0.64
        after: 0.37
        unit: " m"
      - name: "Heading error"
        before: 6.8
        after: 1.2
        unit: "°"
    caption: "Localization error (RMSE) against RTK GPS, before and after I corrected the vector."
    section: "Finding a flipped sign"
---

I lead the localization subteam for CMU's driverless FSAE car. I've onboarded 10+ new members and plan our projects.

## My first season

I built an Extended Kalman Filter that fuses LiDAR and camera detections with IMU velocity readings for real-time state estimation, running on the car at up to 10 m/s. I also wrote a simulator for testing racing lines, where minimum-curvature optimization cut simulated lap times by 20%. We finished the season 2nd in driverless and 4th overall at FSAE Michigan 2026.

## Finding a flipped sign

I built a tool that benchmarks our localization and association methods against RTK GPS ground truth. Using it, and reviewing our recorded data in Foxglove, I compared the car's ground speed sensor with its IMU and traced an error in our position estimates to a single setting.

The IMU reports the car's motion at a chosen point, set as a vector from the sensor to that point. Ours was inverted, so it pointed the opposite way, and the readings we fed our filter were for the wrong spot on the car. I corrected the vector, which cut our position error by 42% and our heading error by 82%.

## What I'm working on now

I've developed Joint Compatibility Branch and Bound (JCBB) data association, which cut localization RMSE by 15% over Iterative Closest Point (ICP) association. I'm now leading development of our online factor-graph SLAM pipeline (iSAM2).

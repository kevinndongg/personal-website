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
headline: "Localizing an autonomous racecar."
hook: "I lead the localization subteam for Carnegie Mellon's student-built racecar. We build the real-time software that tells the car where it is on the track."
stat:
  value: "2nd place"
  label: "driverless team at FSAE Michigan 2026"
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
    width: 1896
    height: 1062
    alt: "Two 3D views in Foxglove showing the car's position and the skidpad cones during the run"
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
    caption: "Localization RMSE while moving against RTK GPS"
    section: "Finding a flipped sign"
---

We're currently building an online factor-graph SLAM pipeline, which maps the track and locates the car on it at the same time. I plan the subteam's projects and have onboarded 10+ new members.

## My first season

I built an Extended Kalman Filter that fuses LiDAR and camera detections with IMU velocity readings for real-time state estimation, running on the car at up to 10 m/s. I also wrote a simulator for testing racing lines, where minimum-curvature optimization cut simulated lap times by 20%. We finished the season 2nd in driverless and 4th overall at FSAE Michigan 2026.

## Finding a flipped sign

I built a tool that benchmarks our localization against RTK GPS ground truth. Using it alongside Foxglove, I noticed that our IMU and ground speed sensor disagreed, mostly in turns.

The cause was an inverted IMU offset vector. Fixing that gave both of these drops in error.

## What I'm working on now

I've developed Joint Compatibility Branch and Bound (JCBB) data association, which cut localization RMSE by 15% over Iterative Closest Point (ICP) association. I'm now leading development of our online factor-graph SLAM pipeline (iSAM2).

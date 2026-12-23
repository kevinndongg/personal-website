---
title: "Carnegie Mellon Racing"
image: "./CMR_Logo.png"
alt: "CMR logo"
summary: "Localization for CMU's driverless racecar. Cut position error 40% and heading error 80%, measured against RTK GPS."
cardCover: "/media/cmr/skidpad-run.jpg"
accentColor: "#2f74e0" # (the map's colour for it: without this it would follow `order`)
role: "Localization Lead, Path Planning Software"
dateRange: "Carnegie Mellon University"
expandable: true
organization: "Carnegie Mellon Racing (Autonomous Formula Racing)"
period: "Sept. 2025 – Present"
techStack: ["C++", "Python", "ROS 2", "Docker", "Foxglove"]
animation: "racing-speed-lines"
order: 1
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
cover: "../../assets/stills/cmu-racing.jpg"
coverAlt: "The driverless racecar waiting at the start of a course marked with orange, blue and yellow cones"
headline: "A racecar with no driver has to work out where it is."
stat: "0.64 → 0.37 m"
statLabel: "position error (RMSE), checked against RTK GPS"
problem: "To follow a racing line, a driverless car needs to know where it is and which way it is pointing, in real time, at up to 10 m/s."
did: "I built the Extended Kalman Filter that combines LiDAR, camera and IMU data into one position, and a tool that checks it against RTK GPS. I also wrote a simulator for testing racing lines, and I now lead the localization subteam."
result: "Position error fell 40% and heading error fell 80% after I traced the error to a flipped sign in the motion sensor setup (a negated IMU point-of-interest). In my first season, the team finished 2nd in driverless and 4th overall at FSAE Michigan 2026."
---

I lead the localization subteam for CMU's driverless FSAE car, where I've onboarded 10+ new members and manage the projects around our localization stack.

In my first season, I built an Extended Kalman Filter that fuses LiDAR and camera detections with IMU velocity readings for real-time state estimation, running on the car at up to 10 m/s. I also wrote a simulator for testing racing lines, where minimum-curvature optimization cut simulated lap times by 20%. We finished the season 2nd in driverless and 4th overall at FSAE Michigan 2026.

Since then, I've built a tool that benchmarks our localization and association methods against RTK GPS ground truth. This tool enabled me to reduce position RMSE by 40% (0.64 m to 0.37 m), and reduce heading RMSE by 80% (6.8° to 1.2°) by tracing the error to a negated IMU point-of-interest.

I've also developed Joint Compatibility Branch and Bound (JCBB) data association, which cut localization RMSE by 15% over Iterative Closest Point (ICP) association. I'm now leading development of our online factor-graph SLAM pipeline (iSAM2).

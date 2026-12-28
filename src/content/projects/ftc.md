---
title: "FIRST Tech Challenge"
image: "./blucrulogo.png"
alt: "Blu Cru logo"
summary: "The full software stack for a competition robot, autonomous and driver-controlled."
role: "Team Captain, Software Lead"
dateRange: "High School"
organization: "Team 6417, Blu Cru"
period: "Sept. 2022 – Aug. 2025"
techStack: ["Java", "OpenCV", "Python"]
order: 4
cover: "./covers/ftc.jpg"
headline: "Three seasons of high school robotics."
hook: "I was team captain and wrote the robot's full software stack. It was my introduction to vision, arm kinematics, localization and autonomous routines."
stat:
  value: "7th of 7,000+"
  label: "teams worldwide, at our highest"
media:
  - type: image
    src: "./ftc-object-detection-camera.jpg"
    alt: "The robot camera's view of scattered red, yellow and blue samples, each outlined by a detection box"
    size: half
    caption: "Detections in camera view"
    section: "Vision"
  - type: image
    src: "./ftc-object-detection-topdown.jpg"
    alt: "Detections, warped to a top-down projection"
    size: half
    caption: "Detections, warped to a top-down projection"
    section: "Vision"
  - type: video
    src: "/media/ftc/arm-kinematics.mp4"
    poster: "/media/ftc/arm-kinematics.jpg"
    width: 1120
    height: 630
    alt: "An animated diagram of the telescoping arm on its chassis, with its lengths and angles marked and the matrix for each joint appearing beside it"
    gif: true
    caption: "The arm's geometry, joint by joint"
    section: "Arm"
  - type: video
    src: "/media/ftc/heart.mp4"
    poster: "/media/ftc/heart.jpg"
    width: 1280
    height: 720
    alt: "The robot's arm moves its claw along the outline of a heart"
    size: half
    caption: "Tracing a heart with inverse kinematics"
    section: "Arm"
  - type: video
    src: "/media/ftc/hang.mp4"
    poster: "/media/ftc/hang.jpg"
    width: 720
    height: 1280
    alt: "The robot extends its arm and hangs from the rig"
    size: half
    caption: "The climb"
    section: "Arm"
  - type: video
    src: "/media/ftc/auto.mp4"
    poster: "/media/ftc/auto.jpg"
    width: 720
    height: 1280
    alt: "The robot drives itself between the pit of samples and the basket, picking up a sample and scoring it, twice"
    size: half
    caption: "Two autonomous scoring cycles"
    section: "Autonomy"
  - type: video
    src: "/media/ftc/specimen-auto.mp4"
    poster: "/media/ftc/specimen-auto.jpg"
    width: 720
    height: 1280
    alt: "The robot drives itself between the wall and the bar, picking up red specimens and hanging them one after another"
    size: half
    caption: "A specimen autonomous routine"
    section: "Autonomy"
  - type: youtube
    id: "jKsmP8jkICs"
    title: "A full practice match with robot 6417"
    poster: "/media/ftc/match-poster.jpg"
    start: 6
    caption: "A full practice match"
---

I captained the team and wrote our robot's full software stack. We ranked as high as 7th of 7,000+ teams worldwide, and captained a playoff alliance at the World Championship.

## 2024–25

### Vision

For pickups, I built our camera pipeline, using OpenCV and a homography to find each game piece's position and angle on the floor.

### Arm

To reach them, I derived forward and inverse kinematics for our 4-DOF telescoping arm and moved it along Hermite spline paths. The arm also helped our robot climb, using a magnet on its end effector to pick up a hook and place it on a bar.

### Autonomy

I built our autonomous routines to recover on their own, using the claw sensor to catch missed pickups and retry, which improved scoring consistency by 40%. For driver control, I also automated the specimen scoring cycle.

### Localization and control

Underneath, I wrote PID control for the drivetrain and arm, motion profiles for smooth movement, and localization that fuses odometry and IMU readings with AprilTags, correcting for camera delay.

## 2023–24

I wrote multi-cycle autonomous routines that used OpenCV to find the randomized team prop and choose where to score. If the robot got knocked off course under the field truss, it noticed from its heading, corrected its position estimate and rerouted.

## Awards

- World: 3rd place Innovate Award in the Edison Division (2025), qualified in 2023 and 2025
- Chesapeake: champions (2023), runners-up (2024, 2025), Design Award (2025), 3rd place Control Award (2024)
- Individual: Dean's List Semifinalist (2024)

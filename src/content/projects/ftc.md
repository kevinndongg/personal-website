---
title: "FIRST Tech Challenge"
image: "./blucrulogo.png"
alt: "Blu Cru logo"
summary: "Wrote the full robot software stack for a team ranked as high as 7th of 7,000+ worldwide."
cardCover: "/media/ftc/match-poster.jpg"
role: "Team Captain, Software Lead"
dateRange: "High School"
expandable: true
organization: "FIRST Tech Challenge, team 6417 (Int'l Robotics Competition)"
cardBrand: "FIRST Tech Challenge"
cardNote: "Blu Cru, #6417"
period: "Sept. 2022 – Aug. 2025"
techStack: ["Java", "OpenCV", "Python"]
animation: "ftc-gears"
order: 4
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
    src: "/media/ftc/object-detection.mp4"
    poster: "/media/ftc/object-detection.jpg"
    width: 538
    height: 960
    alt: "The robot finds a sample with OpenCV, then reaches out with its arm and picks it up"
    size: half
    caption: "Finding and picking up a sample"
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
  - type: image
    src: "./ftc-arm-kinematics.jpg"
    alt: "Diagram of the robot's telescoping arm on its chassis, with the arm angle and the position of the arm's base marked"
    caption: "The arm's geometry"
    section: "Arm"
  - type: youtube
    id: "jKsmP8jkICs"
    title: "A full practice match with robot 6417"
    poster: "/media/ftc/match-poster.jpg"
    start: 6
    caption: "A full practice match"
cover: "../../assets/stills/ftc.jpg"
coverAlt: "A miniature 3D model of a robotics competition field, with robots, game pieces and a yellow duck mascot"
headline: "A robot that notices when it misses, and tries again."
stat: "As high as 7th"
statLabel: "of 7,000+ teams worldwide"
problem: "In the autonomous part of a match, nobody is driving. The robot has to find game pieces, pick them up, and recover by itself when a grab fails."
did: "I designed and shipped the full software stack: camera vision, arm kinematics, PID control, motion profiles and localization. My autonomous routines use the claw sensor to catch a missed pickup and retry."
result: "Recovering from misses improved scoring consistency by 40%. As captain, I led our team to become a playoff captain at the World Championship."
---

I designed and shipped the full software stack for a robot that ranked as high as 7th of 7,000+ teams worldwide, and led our team to become a playoff captain at the World Championship.

## 2024–25

### Vision

For pickups, I built our camera pipeline, using OpenCV and a homography to find each game piece's position and angle on the floor.

### Arm

To reach them, I derived forward and inverse kinematics for our 4-DOF telescoping arm and moved it along Hermite spline paths. This also helped our robot climb, where a magnet on the end effector attached to a hook, and raised it onto a bar. 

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

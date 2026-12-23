// What each project's poster says, twice. The facts are the ones in src/content/projects; titles, roles, dates and tools are read from there.
interface Side {
  headline: string;
  /** the big number, and its width in the headline font (em), so that it can be set as large as its column */
  number: [text: string, em: number];
  label: string;
}
export interface Poster {
  id: string;
  colour: string;
  ink: string;
  normal: Side & { text: string[] };
  engineer: Side & { problem: string; did: string; result: string };
  /** one line for the summary at the end */
  short: string;
}

const INK = "#17130F";

export const posters: Poster[] = [
  {
    id: "cmu-racing",
    colour: "#D42A25",
    ink: "#FFFFFF",
    normal: {
      headline: "The car can't ask for directions.",
      number: ["40%", 2.75],
      label: "less error in where the car thinks it is: typically 0.64 m off before, 0.37 m after.",
      text: [
        "Carnegie Mellon Racing has a racecar that drives itself. To do that, it has to know exactly where it is, all the time. Kevin leads the group of students working on that part.",
        "In his first season the team finished 2nd among the driverless cars, and 4th overall, at FSAE Michigan 2026.",
      ],
    },
    engineer: {
      headline: "Localization for a driverless racecar.",
      number: ["0.37 m", 4.2],
      label: "position RMSE against RTK GPS, down from 0.64 m. Heading: 6.8° to 1.2°.",
      problem: "Real-time state estimation for a driverless Formula SAE car, running on the car at up to 10 m/s.",
      did: "Built the Extended Kalman Filter fusing LiDAR and camera detections with IMU velocity, a benchmark against RTK GPS ground truth, and JCBB data association. Now leading the online factor-graph SLAM pipeline (iSAM2).",
      result: "Position RMSE down 40% and heading RMSE down 80%, by tracing the error to a negated IMU point-of-interest. JCBB cut localization RMSE by 15% over ICP.",
    },
    short: "Built the car's EKF (LiDAR, camera, IMU). Cut position RMSE 40% and heading RMSE 80%. Team: 2nd in driverless, FSAE Michigan 2026.",
  },
  {
    id: "auton-lab-vision",
    colour: "#16243F",
    ink: "#FFFFFF",
    normal: {
      headline: "Who needs help first?",
      number: ["3rd", 2.6],
      label: "place for medical triage AI in the DARPA Triage Challenge, as a team.",
      text: [
        "When many people are hurt at once, someone has to work out who to reach first. At Carnegie Mellon's Auton Lab, Kevin worked on AI that looks at photos taken from drones and helps make that call.",
        "He also built a prototype that combines several observations into one estimate of an injury.",
      ],
    },
    engineer: {
      headline: "Casualty triage from UAV images.",
      number: ["+13%", 3.7],
      label: "over the standalone model, in Monte Carlo simulations of the decision-making prototype.",
      problem: "Triage casualties from UAV images, and turn uncertain observations into decisions.",
      did: "Researched vision transformers for the task and got the DINOv3 model running in the triage pipeline as a Docker inference server. Prototyped a Bayesian network that fuses observations, with an influence diagram choosing the decisions.",
      result: "The team placed 3rd for medical triage AI. The prototype beat the standalone model by 13% in Monte Carlo sims.",
    },
    short: "Put a DINOv3 model into the triage pipeline. Decision prototype beat the standalone model by 13% in simulation. Team: 3rd in medical triage AI.",
  },
  {
    id: "temple-allen-internship",
    colour: "#0F7A50",
    ink: "#FFFFFF",
    normal: {
      headline: "Robots need eye exams too.",
      number: ["1 summer", 5.75],
      label: "as a robotics software intern, May to August 2025.",
      text: [
        "A robot that sees through cameras needs them set up properly, and that was slow work done by hand. Kevin built the tools that replaced it.",
        "He also reorganised the part of the software that keeps track of what the robot is doing, so that it is quicker to build on.",
      ],
    },
    engineer: {
      headline: "ROS 2 tools and state machines.",
      number: ["ROS 2", 3.9],
      label: "in C++ and Python, with OpenCV and rqt.",
      problem: "Vision parameter tuning and camera calibration were slow, manual processes.",
      did: "Built internal tools for both. Redesigned the state machine architecture and improved multithreaded synchronization.",
      result: "The manual processes were replaced, the state machine was redesigned to speed up development, and unnecessary thread wake-ups were cut.",
    },
    short: "Built vision tuning and camera calibration tools, redesigned the state machine architecture, cut unnecessary thread wake-ups.",
  },
  {
    id: "ftc",
    colour: "#FFD02E",
    ink: INK,
    normal: {
      headline: "It misses. It tries again.",
      number: ["7th", 2.6],
      label: "of 7,000+ teams worldwide, at the robot's highest ranking.",
      text: [
        "In high school, Kevin captained a robotics team and built all of its robot's software. The robot finds game pieces with a camera, reaches out and grabs them. If it misses, it notices, and has another go.",
        "It also climbs. Please watch the climb. Please also notice who is standing behind it.",
      ],
    },
    engineer: {
      headline: "The full stack for a competition robot.",
      number: ["+40%", 3.7],
      label: "scoring consistency, from routines that catch a missed pickup and retry.",
      problem: "Find, pick up and score game pieces, both autonomously and with a driver.",
      did: "OpenCV and homography vision, forward and inverse kinematics for a 4-DOF telescoping arm on Hermite splines, PID and motion profiles, and localization fusing odometry, IMU and AprilTags.",
      result: "Ranked as high as 7th of 7,000+ teams worldwide. Kevin led the team to become a playoff captain at the World Championship.",
    },
    short: "Built the robot's full software stack: vision, arm kinematics, control, localization. Ranked as high as 7th of 7,000+ teams worldwide.",
  },
  {
    id: "uav-obstacle-detection",
    colour: "#58B7F0",
    ink: INK,
    normal: {
      headline: "Look before you land.",
      number: ["6×", 1.9],
      label: "and more: how much slower the more accurate AI was, per picture. You can't have everything.",
      text: [
        "Delivery drones have to land where there are people, cars and bikes. Kevin co-authored a published paper on spotting them first.",
        "He compared two kinds of AI for the job. One was more accurate. The other was much faster.",
      ],
    },
    engineer: {
      headline: "RT-DETR against YOLOv8, from the air.",
      number: ["0.53", 3.1],
      label: "mAP@0.5 for RT-DETR on VisDrone, against 0.49 for YOLOv8.",
      problem: "Detect people, cars and bikes around a delivery drone's landing site.",
      did: "Fine-tuned RT-DETR, a transformer-based detector, and benchmarked it against YOLOv8 on the VisDrone aerial dataset.",
      result: "RT-DETR was more accurate (0.53 vs. 0.49 mAP@0.5) but over 6× slower per frame. Published at the AIAA Aviation Forum.",
    },
    short: "Co-authored an AIAA Aviation Forum paper. Fine-tuned RT-DETR: 0.53 vs. 0.49 mAP@0.5 for YOLOv8, but over 6× slower.",
  },
];

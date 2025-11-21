import { StatusBar } from "expo-status-bar";
import { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  StyleSheet,
  Dimensions,
  Text,
  TouchableOpacity,
} from "react-native";
import { SafeAreaView, SafeAreaProvider } from "react-native-safe-area-context";
import { Accelerometer } from "expo-sensors";

const { width: screenWidth, height: screenHeight } = Dimensions.get("window");

const ROAD_PADDING = 32;
const ROAD_WIDTH = screenWidth - ROAD_PADDING * 2;
const LANE_COUNT = 2;
const LANE_WIDTH = ROAD_WIDTH / LANE_COUNT;

const PLAYER_CAR_WIDTH = 60;
const PLAYER_CAR_HEIGHT = 100;
const PLAYER_RESPONSIVENESS = 0.25;
const PLAYER_SMOOTHING = 0.15;

const TRAFFIC_CAR_WIDTH = 60;
const TRAFFIC_CAR_HEIGHT = 100;

const TRAFFIC_SPAWN_INTERVAL = 1800;
const TRAFFIC_UPDATE_INTERVAL = 16;
const TRAFFIC_BASE_SPEED = 4;
const TRAFFIC_SPEED_VARIANCE = 0;
const MIN_SPAWN_GAP = TRAFFIC_CAR_HEIGHT * 2;

const DISTANCE_TICK_MS = 200;
const DISTANCE_PER_TICK = 0.15;

const clampToRoad = (value) =>
  Math.max(
    ROAD_PADDING,
    Math.min(ROAD_PADDING + ROAD_WIDTH - PLAYER_CAR_WIDTH, value)
  );

const getLaneX = (laneIndex) =>
  ROAD_PADDING +
  laneIndex * LANE_WIDTH +
  (LANE_WIDTH - TRAFFIC_CAR_WIDTH) / 2;

function isColliding(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export default function App() {
  const [playerX, setPlayerX] = useState(
    ROAD_PADDING + (ROAD_WIDTH - PLAYER_CAR_WIDTH) / 2
  );
  const [trafficCars, setTrafficCars] = useState([]);
  const [gameOver, setGameOver] = useState(false);
  const [distance, setDistance] = useState(0);
  const [overtakes, setOvertakes] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [containerHeight, setContainerHeight] = useState(screenHeight);
  const targetPlayerXRef = useRef(playerX);
  const playerCarRef = useRef({
    x: playerX,
    y: Math.max(0, containerHeight - PLAYER_CAR_HEIGHT - 40),
    width: PLAYER_CAR_WIDTH,
    height: PLAYER_CAR_HEIGHT,
  });
  const animationFrameRef = useRef(null);

  const playerCar = useMemo(
    () => ({
      x: playerX,
      y: Math.max(0, containerHeight - PLAYER_CAR_HEIGHT - 40),
      width: PLAYER_CAR_WIDTH,
      height: PLAYER_CAR_HEIGHT,
    }),
    [playerX, containerHeight]
  );

  useEffect(() => {
    playerCarRef.current = playerCar;
  }, [playerCar]);

  const totalScore = useMemo(
    () => Math.round(distance * 5 + overtakes * 15),
    [distance, overtakes]
  );

  useEffect(() => {
    Accelerometer.setUpdateInterval(10);

    const subscription = Accelerometer.addListener(({ x }) => {
      const move = x * -40;
      targetPlayerXRef.current = clampToRoad(
        targetPlayerXRef.current + move * PLAYER_RESPONSIVENESS
      );
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (gameOver) {
      return;
    }

    const interval = setInterval(() => {
      setDistance((prev) => prev + DISTANCE_PER_TICK);
    }, DISTANCE_TICK_MS);

    return () => clearInterval(interval);
  }, [gameOver]);

  useEffect(() => {
    const step = () => {
      setPlayerX((prevX) => {
        const target = targetPlayerXRef.current;
        const nextX = prevX + (target - prevX) * PLAYER_SMOOTHING;
        return Math.abs(nextX - target) < 0.5 ? target : nextX;
      });

      animationFrameRef.current = requestAnimationFrame(step);
    };

    animationFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (totalScore > highScore) {
      setHighScore(totalScore);
    }
  }, [totalScore, highScore]);

  useEffect(() => {
    if (gameOver) {
      return;
    }

    const interval = setInterval(() => {
      const laneIndex = Math.floor(Math.random() * LANE_COUNT);

      setTrafficCars((prev) => {
        const laneHasSpace = prev
          .filter((car) => car.laneIndex === laneIndex)
          .every((car) => car.y > MIN_SPAWN_GAP);

        if (!laneHasSpace) {
          return prev;
        }

        const laneX = getLaneX(laneIndex);
        const car = {
          id: Date.now(),
          x: laneX,
          y: -TRAFFIC_CAR_HEIGHT,
          width: TRAFFIC_CAR_WIDTH,
          height: TRAFFIC_CAR_HEIGHT,
          speed: TRAFFIC_BASE_SPEED + Math.random() * TRAFFIC_SPEED_VARIANCE,
          laneIndex,
        };

        return [...prev, car];
      });
    }, TRAFFIC_SPAWN_INTERVAL);

    return () => clearInterval(interval);
  }, [gameOver]);

  useEffect(() => {
    if (gameOver) {
      return;
    }

    const interval = setInterval(() => {
      setTrafficCars((prevCars) => {
        const nextCars = [];
        let overtakesAwarded = 0;
        let collided = false;

        prevCars.forEach((car) => {
          const nextY = car.y + car.speed;
          const updatedCar = { ...car, y: nextY };

          if (isColliding(updatedCar, playerCarRef.current)) {
            collided = true;
            return;
          }

          if (nextY > containerHeight) {
            overtakesAwarded += 1;
            return;
          }

          nextCars.push(updatedCar);
        });

        if (overtakesAwarded) {
          setOvertakes((prev) => prev + overtakesAwarded);
        }

        if (collided) {
          setGameOver(true);
          return [];
        }

        return nextCars;
      });
    }, TRAFFIC_UPDATE_INTERVAL);

    return () => clearInterval(interval);
  }, [gameOver, containerHeight]);

  const handleRestart = () => {
    setTrafficCars([]);
    setDistance(0);
    setOvertakes(0);
    const centerX = ROAD_PADDING + (ROAD_WIDTH - PLAYER_CAR_WIDTH) / 2;
    targetPlayerXRef.current = centerX;
    setPlayerX(centerX);
    setGameOver(false);
  };

  const renderHud = () => (
    <View style={styles.hud}>
      <View style={styles.scoreRow}>
        <Text style={styles.scoreLabel}>Score</Text>
        <Text style={styles.scoreValue}>{totalScore}</Text>
      </View>
      <View style={styles.statsRow}>
        <View style={styles.statPill}>
          <Text style={styles.statLabel}>Distance</Text>
          <Text style={styles.statValue}>{distance.toFixed(1)} km</Text>
        </View>
        <View style={styles.statPill}>
          <Text style={styles.statLabel}>Overtakes</Text>
          <Text style={styles.statValue}>{overtakes}</Text>
        </View>
      </View>
    </View>
  );

  const renderRoad = () => (
    <View style={styles.road}>
      {Array.from({ length: LANE_COUNT - 1 }).map((_, index) => (
        <View
          key={`lane-${index}`}
          style={[styles.laneLine, { left: LANE_WIDTH * (index + 1) }]}
        />
      ))}
    </View>
  );

  const renderGameView = () => (
    <SafeAreaView style={styles.safeArea}>
      <View
        style={styles.container}
        onLayout={({ nativeEvent }) =>
          setContainerHeight(nativeEvent.layout.height)
        }
      >
        <StatusBar style="light" hidden />
        {renderRoad()}
        {renderHud()}
        {trafficCars.map((car) => (
          <CarSprite
            key={car.id}
            style={{ left: car.x, top: car.y }}
            bodyColor="#FF6B6B"
            borderColor="#702323"
            accentColor="#FBC531"
            windowColor="rgba(255,255,255,0.85)"
            tailLightColor="#FF4D4D"
            headLightColor="#FFE66D"
          />
        ))}
        <CarSprite
          style={{ left: playerX, bottom: 40 }}
          bodyColor="#4C8BFF"
          borderColor="#163A85"
          accentColor="#8AF5FF"
          windowColor="rgba(255,255,255,0.8)"
          tailLightColor="#FF4D4D"
          headLightColor="#FFFFFF"
        />
        <Text style={styles.instruction}>Tilt to steer</Text>
      </View>
    </SafeAreaView>
  );

  const renderGameOver = () => (
    <SafeAreaView style={styles.safeArea}>
      <View
        style={styles.container}
        onLayout={({ nativeEvent }) =>
          setContainerHeight(nativeEvent.layout.height)
        }
      >
        <StatusBar style="light" hidden />
        <View style={styles.gameOverCard}>
          <Text style={styles.gameOverTitle}>Crash!</Text>
          <Text style={styles.gameOverScore}>Score {totalScore}</Text>
          <Text style={styles.gameOverDetail}>High score {highScore}</Text>
          <View style={styles.gameOverStats}>
            <Text style={styles.gameOverStat}>
              Distance · {distance.toFixed(1)} km
            </Text>
            <Text style={styles.gameOverStat}>Overtakes · {overtakes}</Text>
          </View>
          <TouchableOpacity onPress={handleRestart} style={styles.restartButton}>
            <Text style={styles.restartText}>Race again</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );

function CarSprite({
  style,
  bodyColor,
  borderColor,
  accentColor,
  windowColor,
  tailLightColor,
  headLightColor,
}) {
  return (
    <View
      style={[
        styles.carBody,
        { backgroundColor: bodyColor, borderColor },
        style,
      ]}
    >
      <View
        style={[styles.carStripe, { backgroundColor: accentColor }]}
      />
      <View
        style={[styles.carWindow, { backgroundColor: windowColor }]}
      />
      <View
        style={[
          styles.carLight,
          styles.tailLight,
          { backgroundColor: tailLightColor },
        ]}
      />
      <View
        style={[
          styles.carLight,
          styles.tailLightRight,
          { backgroundColor: tailLightColor },
        ]}
      />
      <View
        style={[
          styles.carLight,
          styles.headLight,
          { backgroundColor: headLightColor },
        ]}
      />
      <View
        style={[
          styles.carLight,
          styles.headLightRight,
          { backgroundColor: headLightColor },
        ]}
      />
    </View>
  );
}

  return (
    <SafeAreaProvider>
      {gameOver ? (
        renderGameOver()
      ) : (
        renderGameView()
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#06070A",
  },
  container: {
    flex: 1,
    backgroundColor: "#06070A",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  road: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: ROAD_WIDTH,
    left: ROAD_PADDING,
    backgroundColor: "#1f1f1f",
    borderRadius: 24,
    borderWidth: 4,
    borderColor: "#2c2c2c",
    overflow: "hidden",
  },
  laneLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: "#fdfdfd",
    opacity: 0.2,
  },
  hud: {
    position: "absolute",
    top: 20,
    width: screenWidth - 40,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  scoreRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  scoreLabel: {
    color: "#959DFF",
    fontSize: 14,
    fontFamily: "Courier",
  },
  scoreValue: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "700",
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  statPill: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginHorizontal: 4,
  },
  statLabel: {
    color: "#9AA0B8",
    fontSize: 12,
    marginBottom: 2,
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
  carBody: {
    position: "absolute",
    width: TRAFFIC_CAR_WIDTH,
    height: TRAFFIC_CAR_HEIGHT,
    borderRadius: 10,
    borderWidth: 3,
    overflow: "hidden",
  },
  carStripe: {
    position: "absolute",
    ...StyleSheet.absoluteFillObject,
    marginHorizontal: 18,
    borderRadius: 6,
  },
  carWindow: {
    position: "absolute",
    top: 18,
    left: 10,
    right: 10,
    height: 30,
    borderRadius: 6,
  },
  carLight: {
    position: "absolute",
    width: 14,
    height: 8,
    borderRadius: 4,
  },
  tailLight: {
    bottom: 6,
    left: 10,
  },
  tailLightRight: {
    bottom: 6,
    right: 10,
  },
  headLight: {
    top: 6,
    left: 10,
  },
  headLightRight: {
    top: 6,
    right: 10,
  },
  instruction: {
    position: "absolute",
    bottom: 12,
    color: "rgba(255,255,255,0.8)",
    fontSize: 14,
    letterSpacing: 0.5,
  },
  gameOverCard: {
    width: screenWidth - 64,
    backgroundColor: "rgba(0,0,0,0.7)",
    borderRadius: 24,
    paddingVertical: 32,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  gameOverTitle: {
    color: "#FF6B6B",
    fontSize: 32,
    fontWeight: "700",
    marginBottom: 8,
  },
  gameOverScore: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "600",
  },
  gameOverDetail: {
    color: "#9AA0B8",
    marginTop: 4,
    marginBottom: 12,
  },
  gameOverStats: {
    width: "100%",
    marginBottom: 20,
  },
  gameOverStat: {
    color: "#FFFFFF",
    fontSize: 16,
    marginBottom: 4,
  },
  restartButton: {
    marginTop: 8,
    paddingVertical: 12,
    paddingHorizontal: 26,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#FFFFFF",
  },
  restartText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
});
"use client";
import React, { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";

const MotionDiv = motion.div;

export const ContainerScroll = ({
  titleComponent,
  children
}) => {
  const containerRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
  });
  const [isMobile, setIsMobile] = React.useState(false);
  const prefersReducedMotion = useReducedMotion();

  React.useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => {
      window.removeEventListener("resize", checkMobile);
    };
  }, []);

  const scaleRange = useTransform(
    scrollYProgress,
    [0, 1],
    isMobile ? [0.7, 0.9] : [1.05, 1]
  );
  const rotateRange = useTransform(scrollYProgress, [0, 1], [16, 0]);
  const translateRange = useTransform(scrollYProgress, [0, 1], [0, -48]);

  const rotate = prefersReducedMotion ? 0 : rotateRange;
  const scale = prefersReducedMotion ? 1 : scaleRange;
  const translate = prefersReducedMotion ? 0 : translateRange;

  return (
    <div
      className="relative flex h-[46rem] items-center justify-center px-4 py-8 sm:px-6 md:h-[58rem] md:py-14 lg:px-8"
      ref={containerRef}
    >
      <div
        className="relative w-full py-6 md:py-12"
        style={{
          perspective: "1000px",
        }}
      >
        <Header translate={translate} titleComponent={titleComponent} />
        <Card rotate={rotate} translate={translate} scale={scale}>
          {children}
        </Card>
      </div>
    </div>
  );
};

export const Header = ({
  translate,
  titleComponent
}) => {
  return (
    <MotionDiv
      style={{
        translateY: translate,
      }}
      className="mx-auto max-w-5xl text-center"
    >
      {titleComponent}
    </MotionDiv>
  );
};

export const Card = ({
  rotate,
  scale,
  children
}) => {
  return (
    <MotionDiv
      style={{
        rotateX: rotate,
        scale,
        boxShadow:
          "0 0 #0000004d, 0 9px 20px #0000004a, 0 37px 37px #00000042, 0 84px 50px #00000026, 0 149px 60px #0000000a, 0 233px 65px #00000003",
      }}
      className="mx-auto -mt-4 h-[31rem] w-full max-w-6xl rounded-[28px] border border-white/15 bg-[#121218] p-2 shadow-2xl sm:-mt-6 md:h-[39rem] md:p-3"
    >
      <div className="h-full w-full overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#09090d]">
        {children}
      </div>
    </MotionDiv>
  );
};

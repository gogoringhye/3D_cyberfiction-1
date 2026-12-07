function locomotive() {
  gsap.registerPlugin(ScrollTrigger); //ScrollTrigger를 통해 스크롤 애니메이션을 관리하기위한 도구입니다.

  /* SMOOTH SCROLL */
  const locoScroll = new LocomotiveScroll({
    el: document.querySelector("#main"),
    smooth: true,
  });
  //locoScroll객체를 생성, 스크롤 관련 동작을 제어하는데 사용됩니다.
  // el: document.querySelector("#main")--> #main이라는 CSS선택자로 해당하는 HTML요소를 스크롤 컨테이너로 지정합니다.(#main영역이 LocomotiveScroll이 적용되는 범위이다)
  //smooth: true  --> 부드러운 스크롤을 활성화합니다.

  locoScroll.on("scroll", ScrollTrigger.update); //LocomotiveScroll의 Scroll 이벤트가 발생할때마다 ScrollTrigger의 update함수를 호출합니다. 이것은 스크롤 이벤트와 ScrollTrigger간의 연동을 설정합니다.

  ScrollTrigger.scrollerProxy("#main", {
    scrollTop(value) {
      return arguments.length
        ? locoScroll.scrollTo(value, 0, 0)
        : locoScroll.scroll.instance.scroll.y;
    },
    //ScrollTrigger의 스크롤프록시(스크롤에 대한 인테페이스를 제어,조작)를 설정한다. 이 부분은 ScrollTrigger가 LocomotiveScroll와 함께 작동하도록 만듦

    getBoundingClientRect() {
      return {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      }; //뷰포트의 크기를 반환하는 getBoundingClientRect() 함수를 정의함
    },
    pinType: document.querySelector("#main").style.transform
      ? "transform"
      : "fixed",
  }); //pinType은 #main 요소의 스타일 속성 transform이 설정되어 있으면 transform으로 , 그렇지 않으면 "fixed"로 설정함

  // "refresh" 이벤트를 감지하면 locoScroll.update() 함수를 호출하여 LocomotiveScroll을 업데이트합니다. 스크롤 컨테이너나 내용이 동적으로 변경될 때 사용됩니다.
  ScrollTrigger.addEventListener("refresh", () => locoScroll.update());

  ScrollTrigger.refresh(); //ScrollTrigger를 초기화하고 설정을 적용합니다.
}
//---------------------------------------------

function canvas() {
  const canvas = document.querySelector("#myCanvas");
  const context = canvas.getContext("2d");
  if (!context) return; // CSS first-frame fallback remains visible.

  const frameCount = 300;
  const imageSeq = { frame: 0 };
  const mobile = window.matchMedia("(max-width: 767px)").matches;
  const connection = navigator.connection;
  const slowConnection = connection && (
    connection.saveData || /^(slow-2g|2g|3g)$/.test(connection.effectiveType || "")
  );
  const lowMemory = navigator.deviceMemory && navigator.deviceMemory <= 4;
  const constrained = mobile || lowMemory || slowConnection;
  const maxConcurrent = slowConnection ? 2 : (constrained ? 3 : 4);
  const maxCached = constrained ? 22 : 36;
  const lookAhead = slowConnection ? 8 : (constrained ? 14 : 24);
  const lookBehind = slowConnection ? 4 : (constrained ? 6 : 10);
  const frameDirectory = mobile ? "./img/mobile/" : "./img/";
  const images = new Map();
  const pending = new Set();
  const failures = new Map();
  let target = 0;
  let direction = 1;
  let drawn = -1;
  let firstFinished = false;

  function files(index) {
    return frameDirectory + "male" + String(index + 1).padStart(4, "0") + ".webp";
  }

  function resize() {
    if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      drawAvailable(true);
    }
  }

  function pruneCache() {
    // Keep the current display and nearby frames, not 300 decoded images.
    const wanted = new Set(getCandidates());
    while (images.size > maxCached) {
      let farthest = -1;
      let distance = -1;
      for (const index of images.keys()) {
        if (index === drawn || wanted.has(index)) continue;
        const delta = Math.abs(index - target);
        if (delta > distance) {
          farthest = index;
          distance = delta;
        }
      }
      if (farthest === -1) break;
      images.delete(farthest);
    }
  }

  function drawAvailable(force = false) {
    // If the requested frame is not ready, keep the nearest available one.
    // The current frame wins ties, avoiding flicker or unnecessary redraws.
    let best = images.has(drawn) ? drawn : -1;
    let distance = best === -1 ? Infinity : Math.abs(best - target);
    if (images.has(target)) {
      best = target;
    } else {
      for (const index of images.keys()) {
        const delta = Math.abs(index - target);
        if (delta < distance) {
          best = index;
          distance = delta;
        }
      }
    }
    if (best === -1 || (!force && best === drawn)) return;
    const img = images.get(best);
    if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return;
    scaleImage(img, context);
    drawn = best;
    canvas.classList.add("frame-ready");
  }

  function canLoad(index) {
    if (index < 0 || index >= frameCount || images.has(index) || pending.has(index)) return false;
    const failure = failures.get(index);
    return !failure || (failure.count < 2 && Date.now() >= failure.retryAt);
  }

  function loadFrame(index) {
    if (!canLoad(index)) return;
    pending.add(index);
    const img = new Image();
    img.decoding = "async";
    img.fetchPriority = index === 0 || index === target ? "high" : "low";

    // Install handlers before src, including when the image is cached.
    img.onload = async function () {
      if (typeof img.decode === "function") {
        try { await img.decode(); } catch (_) { /* drawImage can still use a loaded image. */ }
      }
      pending.delete(index);
      img.onload = img.onerror = null;
      if (index === 0) firstFinished = true;
      if (img.naturalWidth && img.naturalHeight) {
        failures.delete(index);
        images.set(index, img);
        drawAvailable();
        pruneCache();
      }
      pump();
    };
    img.onerror = function () {
      pending.delete(index);
      img.onload = img.onerror = null;
      if (index === 0) firstFinished = true;
      const count = (failures.get(index)?.count || 0) + 1;
      failures.set(index, { count, retryAt: Date.now() + 1200 });
      // Retry once, without blocking all other frames.
      if (count < 2) window.setTimeout(pump, 1250);
      pump();
    };
    img.src = files(index);
  }

  // Use the same priority window for loading and eviction, so a nearby
  // frame cannot be repeatedly downloaded and immediately evicted.
  function getCandidates() {
    const candidates = [target];
    for (let step = 1; step <= lookAhead; step++) {
      candidates.push(target + direction * step);
      if (step <= lookBehind) candidates.push(target - direction * step);
    }
    return candidates.filter(index => index >= 0 && index < frameCount);
  }

  function pump() {
    // Only the first frame starts initially. Then prioritize the current frame
    // and nearby frames in the direction of scrolling; cap concurrent requests.
    if (!firstFinished && target === 0) {
      loadFrame(0);
      return;
    }
    for (const index of getCandidates()) {
      if (pending.size >= maxConcurrent) break;
      loadFrame(index);
    }
  }

  function render() {
    const next = Math.max(0, Math.min(frameCount - 1, Math.round(imageSeq.frame)));
    if (next !== target) {
      direction = next > target ? 1 : -1;
      target = next;
    }
    drawAvailable();
    pruneCache();
    pump();
  }

  resize();
  window.addEventListener("resize", resize);
  loadFrame(0);

  gsap.to(imageSeq, {
    frame: frameCount - 1,
    snap: "frame",
    ease: "none",
    scrollTrigger: {
      scrub: 0.15,
      trigger: "#page>canvas",
      start: "top top",
      end: "600% top",
      scroller: "#main",
    },
    onUpdate: render,
  });

  function scaleImage(img, ctx) {
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    const ratio = Math.max(ctx.canvas.width / width, ctx.canvas.height / height);
    const centershift_x = (ctx.canvas.width - width * ratio) / 2;
    const centershift_y = (ctx.canvas.height - height * ratio) / 2;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(img, 0, 0, width, height, centershift_x, centershift_y,
      width * ratio, height * ratio);
  }

  ScrollTrigger.create({
    trigger: "#page>canvas",
    scroller: "#main",
    pin: true,
    start: "top top",
    end: "600% top",
  });
} //canvas()

// The first frame and normal page scrolling still work if a CDN fails.
if (window.gsap && window.ScrollTrigger && window.LocomotiveScroll) {
  document.documentElement.classList.add("scroll-animation-ready");
  locomotive();
  canvas();

  gsap.to("#page1", {
      scrollTrigger:{
          trigger: "#page1", //애니메이션이 시작될 요소
          scroller: "#main", //스크롤이 발생하는 요소
          pin: true, //스크롤하는 동안 트리거 요소 고정시킴
          start: "top top", //애니메이션 시작
          end: "bottom top", //애니메이션 종료
        
      }
  });

  gsap.to("#page2", {
      scrollTrigger:{
          trigger: "#page2", //애니메이션이 시작될 요소
          scroller: "#main", //스크롤이 발생하는 요소
          pin: true, //스크롤하는 동안 트리거 요소 고정시킴
          start: "top top", //애니메이션 시작
          end: "bottom top", //애니메이션 종료
      }
  });
  gsap.to("#page3", {
      scrollTrigger:{
          trigger: "#page3", //애니메이션이 시작될 요소
          scroller: "#main", //스크롤이 발생하는 요소
          pin: true, //스크롤하는 동안 트리거 요소 고정시킴
          start: "top top", //애니메이션 시작
          end: "bottom top", //애니메이션 종료
      }
  });
}

// javascript에서 img태그를 만드는 방법
//<img src="" alt="">
// 1) let imgEle=document.createElement('img')
// imgEle.src="이미지경로";
// imgEle.alt="이미지설명";
// document.body.appendChild(imgEle)

//2)let imgEle = new Image()//이미지태그 만들기
// console.log(imgEle)
// imgEle.src="../img.jpg"
// imgEle.alt="이미지설명"

// gsap.to("#page>canvas",{
//     scrollTrigger:{
//         trigger:"#page>canvas",//애니메이션이 시작될 요소
//         scroller:"#main",//스크롤이 발생하는 요소
//         pin:true,//스크롤하는 동안 트리거 요소 고정시킴
//         start:"top top",//애니메이션 시작
//         end:"600%  top" //애니메이션 종료

//     }
// })

// ScrollTrigger.create({
//     trigger:"#page>canvas",//애니메이션이 시작될 요소
//         scroller:"#main",//스크롤이 발생하는 요소
//         pin:true,//스크롤하는 동안 트리거 요소 고정시킴
//         start:"top top",//애니메이션 시작
//         end:"600%  top" //애니메이션 종료
// })

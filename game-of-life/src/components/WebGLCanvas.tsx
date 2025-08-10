import * as React from "react";

export interface IWebGLGameOfLifeProps {}

export default function WebGLGameOfLife(props: IWebGLGameOfLifeProps) {
  const [isPlaying, setIsPlaying] = React.useState(true);
  const [speed, setSpeed] = React.useState(10); // FPS
  const animationRef = React.useRef<number>(undefined);
  const lastTimeRef = React.useRef<number>(0);

  React.useEffect(() => {
    // Compute vertex shader - simple pass-through
    const computeVertexShader = `#version 300 es
    in vec2 a_position;
    
    void main() {
        gl_Position = vec4(a_position, 0.0, 1.0);
    }`;

    // Compute fragment shader - implements Game of Life rules
    const computeFragmentShader = `#version 300 es
    precision highp float;
    
    uniform sampler2D u_texture;
    uniform vec2 u_resolution;
    
    out vec4 outColor;
    
    void main() {
        vec2 onePixel = 1.0 / u_resolution;
        vec2 texCoord = gl_FragCoord.xy / u_resolution;
        
        // Count living neighbors
        float neighbors = 0.0;
        
        // Check all 8 neighbors
        neighbors += texture(u_texture, texCoord + vec2(-onePixel.x, -onePixel.y)).r;
        neighbors += texture(u_texture, texCoord + vec2( 0.0,        -onePixel.y)).r;
        neighbors += texture(u_texture, texCoord + vec2( onePixel.x, -onePixel.y)).r;
        neighbors += texture(u_texture, texCoord + vec2(-onePixel.x,  0.0)).r;
        neighbors += texture(u_texture, texCoord + vec2( onePixel.x,  0.0)).r;
        neighbors += texture(u_texture, texCoord + vec2(-onePixel.x,  onePixel.y)).r;
        neighbors += texture(u_texture, texCoord + vec2( 0.0,         onePixel.y)).r;
        neighbors += texture(u_texture, texCoord + vec2( onePixel.x,  onePixel.y)).r;
        
        // Get current cell state
        float currentState = texture(u_texture, texCoord).r;
        
        // Apply Conway's Game of Life rules
        float nextState = 0.0;
        
        if (currentState > 0.5) {
            // Cell is alive
            if (neighbors >= 1.5 && neighbors <= 3.5) {
                nextState = 1.0;  // Survives (2 or 3 neighbors)
            }
        } else {
            // Cell is dead
            if (neighbors >= 2.5 && neighbors <= 3.5) {
                nextState = 1.0;  // Becomes alive (exactly 3 neighbors)
            }
        }
        
        outColor = vec4(nextState, nextState, nextState, 1.0);
    }`;

    // Display vertex shader
    const displayVertexShader = `#version 300 es
    in vec2 a_position;
    out vec2 v_texCoord;
    
    void main() {
        gl_Position = vec4(a_position, 0.0, 1.0);
        // Convert from clip space (-1 to 1) to texture space (0 to 1)
        v_texCoord = a_position * 0.5 + 0.5;
    }`;

    // Display fragment shader
    const displayFragmentShader = `#version 300 es
    precision highp float;
    
    uniform sampler2D u_texture;
    in vec2 v_texCoord;
    out vec4 outColor;
    
    void main() {
        float cell = texture(u_texture, v_texCoord).r;
        // Add some color variation for visual interest
        vec3 color = mix(
            vec3(0.1, 0.1, 0.2),  // Dead cells - dark blue
            vec3(0.9, 0.95, 1.0), // Living cells - bright white-blue
            cell
        );
        outColor = vec4(color, 1.0);
    }`;

    // Helper functions
    function createShader(
      gl: WebGL2RenderingContext,
      type: GLenum,
      source: string
    ): WebGLShader | null {
      const shader = gl.createShader(type);
      if (!shader) return null;

      gl.shaderSource(shader, source);
      gl.compileShader(shader);

      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error("Shader compile error:", gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
      }

      return shader;
    }

    function createProgram(
      gl: WebGL2RenderingContext,
      vertexShader: WebGLShader,
      fragmentShader: WebGLShader
    ): WebGLProgram | null {
      const program = gl.createProgram();
      if (!program) return null;

      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error("Program link error:", gl.getProgramInfoLog(program));
        gl.deleteProgram(program);
        return null;
      }

      return program;
    }

    function createTexture(
      gl: WebGL2RenderingContext,
      width: number,
      height: number,
      data: Uint8Array | null = null
    ): WebGLTexture | null {
      const texture = gl.createTexture();
      if (!texture) return null;

      gl.bindTexture(gl.TEXTURE_2D, texture);

      // Important: Use CLAMP_TO_EDGE to handle boundaries properly
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        width,
        height,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        data
      );

      return texture;
    }

    function createFramebuffer(
      gl: WebGL2RenderingContext,
      texture: WebGLTexture
    ): WebGLFramebuffer | null {
      const fb = gl.createFramebuffer();
      if (!fb) return null;

      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0
      );

      return fb;
    }

    function initializeGameState(width: number, height: number): Uint8Array {
      const data = new Uint8Array(width * height);

      // Create some interesting patterns
      const centerX = width / 2;
      const centerY = height / 2;

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;

          // Random initialization with higher density in center
          const distFromCenter = Math.sqrt(
            Math.pow(x - centerX, 2) + Math.pow(y - centerY, 2)
          );
          const maxDist = Math.sqrt(centerX * centerX + centerY * centerY);
          const probability = 0.3 + 0.3 * (1 - distFromCenter / maxDist);

          data[i] = Math.random() < probability ? 255 : 0;
        }
      }

      return data;
    }

    function createFullScreenQuad(
      gl: WebGL2RenderingContext
    ): WebGLBuffer | null {
      const positions = new Float32Array([
        -1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1,
      ]);

      const buffer = gl.createBuffer();
      if (!buffer) return null;

      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

      return buffer;
    }

    // Main setup
    const canvas = document.querySelector("#webgl-canvas") as HTMLCanvasElement;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2");
    if (!gl) {
      console.error("WebGL2 not supported");
      return;
    }

    // Grid dimensions (adjust for performance)
    const gridWidth = 512;
    const gridHeight = 512;

    // Create shaders and programs
    const computeVS = createShader(gl, gl.VERTEX_SHADER, computeVertexShader);
    const computeFS = createShader(
      gl,
      gl.FRAGMENT_SHADER,
      computeFragmentShader
    );
    const displayVS = createShader(gl, gl.VERTEX_SHADER, displayVertexShader);
    const displayFS = createShader(
      gl,
      gl.FRAGMENT_SHADER,
      displayFragmentShader
    );

    if (!computeVS || !computeFS || !displayVS || !displayFS) {
      console.error("Failed to create shaders");
      return;
    }

    const computeProgram = createProgram(gl, computeVS, computeFS);
    const displayProgram = createProgram(gl, displayVS, displayFS);

    if (!computeProgram || !displayProgram) {
      console.error("Failed to create programs");
      return;
    }

    // Get uniform locations
    const computeTextureLocation = gl.getUniformLocation(
      computeProgram,
      "u_texture"
    );
    const computeResolutionLocation = gl.getUniformLocation(
      computeProgram,
      "u_resolution"
    );
    const displayTextureLocation = gl.getUniformLocation(
      displayProgram,
      "u_texture"
    );

    // Create textures and framebuffers for double buffering
    const initialData = initializeGameState(gridWidth, gridHeight);
    const textures = [
      createTexture(gl, gridWidth, gridHeight, initialData),
      createTexture(gl, gridWidth, gridHeight, null),
    ];

    if (!textures[0] || !textures[1]) {
      console.error("Failed to create textures");
      return;
    }

    const framebuffers = [
      createFramebuffer(gl, textures[0]),
      createFramebuffer(gl, textures[1]),
    ];

    if (!framebuffers[0] || !framebuffers[1]) {
      console.error("Failed to create framebuffers");
      return;
    }

    // Create vertex buffers and VAOs
    const quadBuffer = createFullScreenQuad(gl);
    if (!quadBuffer) {
      console.error("Failed to create quad buffer");
      return;
    }

    // Setup compute VAO
    const computeVAO = gl.createVertexArray();
    gl.bindVertexArray(computeVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    const computePosLocation = gl.getAttribLocation(
      computeProgram,
      "a_position"
    );
    gl.enableVertexAttribArray(computePosLocation);
    gl.vertexAttribPointer(computePosLocation, 2, gl.FLOAT, false, 0, 0);

    // Setup display VAO
    const displayVAO = gl.createVertexArray();
    gl.bindVertexArray(displayVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    const displayPosLocation = gl.getAttribLocation(
      displayProgram,
      "a_position"
    );
    gl.enableVertexAttribArray(displayPosLocation);
    gl.vertexAttribPointer(displayPosLocation, 2, gl.FLOAT, false, 0, 0);

    let currentTexture = 0;

    // Resize canvas to display size
    function resizeCanvas() {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    }

    // Animation loop
    function animate(currentTime: number) {
      if (!gl) return;

      // Control frame rate
      const deltaTime = currentTime - lastTimeRef.current;
      const frameInterval = 1000 / speed;

      if (deltaTime >= frameInterval && isPlaying) {
        lastTimeRef.current = currentTime;

        // Step 1: Compute next generation
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers[1 - currentTexture]);
        gl.viewport(0, 0, gridWidth, gridHeight);

        gl.useProgram(computeProgram);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, textures[currentTexture]);
        gl.uniform1i(computeTextureLocation, 0);
        gl.uniform2f(computeResolutionLocation, gridWidth, gridHeight);

        gl.bindVertexArray(computeVAO);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        // Swap buffers
        currentTexture = 1 - currentTexture;
      }

      // Step 2: Always display current state
      resizeCanvas();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);

      gl.useProgram(displayProgram);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures[currentTexture]);
      gl.uniform1i(displayTextureLocation, 0);

      gl.bindVertexArray(displayVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      animationRef.current = requestAnimationFrame(animate);
    }

    // Handle canvas click to reset
    canvas.addEventListener("click", () => {
      const newData = initializeGameState(gridWidth, gridHeight);
      gl.bindTexture(gl.TEXTURE_2D, textures[currentTexture]);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        gridWidth,
        gridHeight,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        newData
      );
    });

    // Start animation
    animationRef.current = requestAnimationFrame(animate);

    // Cleanup
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isPlaying, speed]);

  return (
    <div style={{ width: "100%", height: "100vh", position: "relative" }}>
      <canvas
        id="webgl-canvas"
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          cursor: "pointer",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 20,
          left: 20,
          background: "rgba(0, 0, 0, 0.7)",
          padding: "15px",
          borderRadius: "8px",
          color: "white",
          fontFamily: "monospace",
        }}
      >
        <div style={{ marginBottom: "10px" }}>
          <strong>Conway's Game of Life (WebGL)</strong>
        </div>
        <button
          onClick={() => setIsPlaying(!isPlaying)}
          style={{
            padding: "5px 15px",
            marginRight: "10px",
            cursor: "pointer",
            background: "#4CAF50",
            border: "none",
            borderRadius: "4px",
            color: "white",
          }}
        >
          {isPlaying ? "Pause" : "Play"}
        </button>
        <label>
          Speed:
          <input
            type="range"
            min="1"
            max="60"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            style={{ marginLeft: "10px", verticalAlign: "middle" }}
          />
          <span style={{ marginLeft: "10px" }}>{speed} FPS</span>
        </label>
        <div style={{ marginTop: "10px", fontSize: "12px" }}>
          Click canvas to reset with new pattern
        </div>
      </div>
    </div>
  );
}

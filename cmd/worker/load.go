package main

import (
	"fmt"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

func statValue(data, key string) (uint64, bool) {
	for _, line := range strings.Split(data, "\n") {
		f := strings.Fields(line)
		if len(f) == 2 && f[0] == key {
			n, err := strconv.ParseUint(f[1], 10, 64)
			return n, err == nil
		}
	}
	return 0, false
}

func loadTest() {
	const base = "/sys/fs/cgroup/"
	before, ok := statValue(read(base+"cpu.stat"), "nr_throttled")
	require(ok, "CPU counter unavailable")
	memory := make([]byte, 64<<20)
	for i := 0; i < len(memory); i += 4096 {
		memory[i] = 1
	}
	old := runtime.GOMAXPROCS(4)
	defer runtime.GOMAXPROCS(old)
	var group sync.WaitGroup
	until := time.Now().Add(3 * time.Second)
	for i := 0; i < 4; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			for time.Now().Before(until) {
			}
		}()
	}
	group.Wait()
	after, ok := statValue(read(base+"cpu.stat"), "nr_throttled")
	require(ok && after > before, "no CPU throttling observed (check available CPUs and host load)")
	current, err := strconv.ParseUint(read(base+"memory.current"), 10, 64)
	runtime.KeepAlive(memory)
	require(err == nil && current >= 64<<20 && current <= 512<<20, "memory accounting")
	fmt.Printf("PASS throttled_periods=%d memory_mib=%d\n", after-before, current>>20)
}

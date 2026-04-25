class Prisoner {
    constructor(id, trueThreat, isInstigator, isFalsified) {
        this.id = id;
        this.trueThreat = trueThreat;
        this.trueBehavior = this.trueThreat >= 6 ? 'violent' : 'non-violent';
        this.isInstigator = isInstigator;
        this.isFalsified = isFalsified;
        
        if (this.isInstigator) {
            this.recordedThreat = Math.floor(Math.random() * 5) + 1;
            this.recordedBehavior = 'non-violent';
        } else if (this.isFalsified) {
            this.recordedThreat = Math.floor(Math.random() * 10) + 1;
            this.recordedBehavior = this.recordedThreat >= 6 ? 'non-violent' : 'violent';
        } else {
            this.recordedThreat = this.trueThreat;
            this.recordedBehavior = this.trueBehavior;
        }
        this.floor = -1;
    }
}

class Engine {
    constructor() {
        this.numFloors = 15;
        this.numPrisoners = 100;
        this.maxTurns = 50;
        
        this.reset();
    }
    
    reset() {
        this.turn = 1;
        this.attention = 0;
        this.swapCount = 0;
        this.prisoners = [];
        this.floors = Array.from({length: this.numFloors}, () => []);
        this.heatmapData = Array.from({length: this.numFloors}, () => []);
        this.logs = [];
        this.identifiedInstigator = null;
        
        this.prisonerBeliefs = {};
        this.floorUncertainty = Array(this.numFloors).fill(100);
        this.lastObserved = -1;
        
        this.initPrisoners();
        this.renderFloors();
        this.updateDashboard();
        this.renderHeatmap();
        document.getElementById('log-list').innerHTML = '';
        this.log("Simulation initialized.", "success");
    }
    
    initPrisoners() {
        let pool = [];
        for(let i=1; i<=this.numPrisoners; i++) {
            let isInstigator = (i === 1);
            let isFalsified = (i > 1 && i <= 20);
            let threat = isInstigator ? 10 : Math.floor(Math.random() * 10) + 1;
            let p = new Prisoner(i, threat, isInstigator, isFalsified);
            pool.push(p);
            
            this.prisonerBeliefs[i] = {
                id: i,
                recordedThreat: p.recordedThreat,
                recordedBehavior: p.recordedBehavior,
                estimatedThreat: p.recordedThreat,
                suspicion: 0,
                lastSeenFloor: -1,
                flagged: false
            };
        }
        
        pool.sort(() => Math.random() - 0.5);
        pool.forEach((p, index) => {
            p.floor = index % this.numFloors;
            this.floors[p.floor].push(p);
            this.prisonerBeliefs[p.id].lastSeenFloor = p.floor;
        });
    }

    step() {
        if (this.turn > this.maxTurns) {
            this.log("Simulation complete. Evaluate final separation.", "success");
            return;
        }
        
        let observedFloor = this.chooseObservation();
        this.log(`Turn ${this.turn}: Observing Floor ${observedFloor + 1}`);
        
        this.simulateMovement(observedFloor);
        this.processObservation(observedFloor);
        this.proposeSwap();
        
        this.recordHeatmap();
        this.renderFloors(observedFloor);
        this.renderHeatmap();
        this.updateDashboard();
        
        this.turn++;
    }

    chooseObservation() {
        let bestFloor = -1;
        let maxU = -1;
        for(let i=0; i<this.numFloors; i++) {
            if (i === this.lastObserved) continue;
            let score = this.floorUncertainty[i] + Math.random() * 10;
            if (score > maxU) {
                maxU = score;
                bestFloor = i;
            }
        }
        this.lastObserved = bestFloor;
        return bestFloor;
    }

    simulateMovement(observedFloor) {
        let unobserved = [];
        for(let i=0; i<this.numFloors; i++) {
            if (i !== observedFloor) unobserved.push(i);
        }
        
        let moves = 0;
        for(let i=0; i<40; i++) {
            let f1 = unobserved[Math.floor(Math.random() * unobserved.length)];
            let f2 = unobserved[Math.floor(Math.random() * unobserved.length)];
            if (f1 === f2 || this.floors[f1].length === 0 || this.floors[f2].length === 0) continue;
            
            let i1 = Math.floor(Math.random() * this.floors[f1].length);
            let i2 = Math.floor(Math.random() * this.floors[f2].length);
            let p1 = this.floors[f1][i1];
            let p2 = this.floors[f2][i2];
            
            let avg1 = this.floors[f1].reduce((sum, p) => sum + p.trueThreat, 0) / this.floors[f1].length;
            let avg2 = this.floors[f2].reduce((sum, p) => sum + p.trueThreat, 0) / this.floors[f2].length;
            
            let p1PrefersF2 = Math.abs(p1.trueThreat - avg2) < Math.abs(p1.trueThreat - avg1) || (p1.isInstigator && avg2 > avg1);
            let p2PrefersF1 = Math.abs(p2.trueThreat - avg1) < Math.abs(p2.trueThreat - avg2) || (p2.isInstigator && avg1 > avg2);
            
            if (p1PrefersF2 || p2PrefersF1 || Math.random() < 0.2) {
                p1.floor = f2;
                p2.floor = f1;
                this.floors[f1][i1] = p2;
                this.floors[f2][i2] = p1;
                moves++;
            }
        }
    }

    processObservation(floorIdx) {
        this.floorUncertainty[floorIdx] = 0;
        for(let i=0; i<this.numFloors; i++) {
            if (i !== floorIdx) this.floorUncertainty[i] += 15;
        }
        
        let prisoners = this.floors[floorIdx];
        let avgObservedThreat = prisoners.reduce((s, p) => s + this.prisonerBeliefs[p.id].estimatedThreat, 0) / (prisoners.length || 1);
        
        prisoners.forEach(p => {
            let b = this.prisonerBeliefs[p.id];
            if (b.lastSeenFloor !== floorIdx && b.lastSeenFloor !== -1) {
                if (avgObservedThreat >= 6 && b.recordedThreat < 5) {
                    b.suspicion += 2;
                    b.estimatedThreat = Math.min(10, b.estimatedThreat + 1.5);
                } else if (avgObservedThreat < 5 && b.recordedThreat >= 6) {
                    b.suspicion += 1;
                    b.estimatedThreat = Math.max(1, b.estimatedThreat - 1);
                }
                
                if (b.suspicion >= 4 && !b.flagged) {
                    b.flagged = true;
                    this.log(`Flagged falsified record for Prisoner #${p.id}`, "warning");
                }
                
                if (b.flagged && b.suspicion >= 8 && !this.identifiedInstigator) {
                    this.identifiedInstigator = p.id;
                    this.log(`Identified potential instigator: Prisoner #${p.id}!`, "warning");
                }
            }
            b.lastSeenFloor = floorIdx;
        });
    }

    proposeSwap() {
        let targetViolent = -1, targetNonViolent = -1;
        let vFloor = -1, nvFloor = -1;
        let maxV = -1, minNV = 11;
        
        for(let i=0; i<7; i++) {
            this.floors[i].forEach(p => {
                let b = this.prisonerBeliefs[p.id];
                if (b.estimatedThreat >= 6 && b.estimatedThreat > maxV) {
                    maxV = b.estimatedThreat;
                    targetViolent = p;
                    vFloor = i;
                }
            });
        }
        
        for(let i=7; i<15; i++) {
            this.floors[i].forEach(p => {
                let b = this.prisonerBeliefs[p.id];
                if (b.estimatedThreat < 6 && b.estimatedThreat < minNV) {
                    minNV = b.estimatedThreat;
                    targetNonViolent = p;
                    nvFloor = i;
                }
            });
        }
        
        if (targetViolent !== -1 && targetNonViolent !== -1) {
            targetViolent.floor = nvFloor;
            targetNonViolent.floor = vFloor;
            
            this.floors[vFloor] = this.floors[vFloor].filter(p => p.id !== targetViolent.id);
            this.floors[nvFloor] = this.floors[nvFloor].filter(p => p.id !== targetNonViolent.id);
            
            this.floors[vFloor].push(targetNonViolent);
            this.floors[nvFloor].push(targetViolent);
            
            this.prisonerBeliefs[targetViolent.id].lastSeenFloor = nvFloor;
            this.prisonerBeliefs[targetNonViolent.id].lastSeenFloor = vFloor;
            
            this.swapCount++;
            let cost = this.swapCount > 10 ? (this.swapCount - 10) * 2 : 1;
            this.attention += cost;
            
            this.log(`Swapped P#${targetViolent.id} (F${vFloor+1}) with P#${targetNonViolent.id} (F${nvFloor+1}). Attention -${cost}`);
        }
    }

    recordHeatmap() {
        for(let i=0; i<this.numFloors; i++) {
            let violentCount = this.floors[i].filter(p => p.trueThreat >= 6).length;
            let density = this.floors[i].length > 0 ? violentCount / this.floors[i].length : 0;
            this.heatmapData[i].push(density);
        }
    }

    renderFloors(observedFloor = -1) {
        let container = document.getElementById('floors-container');
        container.innerHTML = '';
        
        for(let i=0; i<this.numFloors; i++) {
            let floorDiv = document.createElement('div');
            floorDiv.className = `floor ${i === observedFloor ? 'observed' : ''}`;
            
            let labelDiv = document.createElement('div');
            labelDiv.className = 'floor-label';
            labelDiv.innerText = `Floor ${i+1}`;
            floorDiv.appendChild(labelDiv);
            
            let cellsDiv = document.createElement('div');
            cellsDiv.className = 'cells';
            
            this.floors[i].forEach(p => {
                let pDiv = document.createElement('div');
                pDiv.className = 'prisoner';
                pDiv.innerText = p.id;
                
                let b = this.prisonerBeliefs[p.id];
                let visualClass = 'unknown';
                if (b.flagged && b.estimatedThreat >= 6) visualClass = 'violent';
                else if (b.flagged && b.estimatedThreat < 6) visualClass = 'non-violent';
                else if (b.recordedBehavior === 'violent') visualClass = 'violent';
                else if (b.recordedBehavior === 'non-violent') visualClass = 'non-violent';
                
                if (p.id === this.identifiedInstigator) visualClass = 'instigator';
                
                pDiv.classList.add(visualClass);
                pDiv.setAttribute('data-info', `ID: ${p.id} | Rec: ${b.recordedThreat} | Est: ${b.estimatedThreat.toFixed(1)}`);
                cellsDiv.appendChild(pDiv);
            });
            
            floorDiv.appendChild(cellsDiv);
            container.appendChild(floorDiv);
        }
    }
    
    renderHeatmap() {
        let grid = document.getElementById('heatmap-grid');
        grid.innerHTML = '';
        
        for(let i=this.numFloors - 1; i>=0; i--) { 
            let rowDiv = document.createElement('div');
            rowDiv.className = 'heatmap-row';
            
            for(let t=0; t<this.maxTurns; t++) {
                let cellDiv = document.createElement('div');
                cellDiv.className = 'heatmap-cell';
                if (t < this.heatmapData[i].length) {
                    let density = this.heatmapData[i][t];
                    if (density >= 0.6) {
                        cellDiv.style.background = `rgba(239, 68, 68, ${density})`; 
                    } else if (density <= 0.4) {
                        cellDiv.style.background = `rgba(16, 185, 129, ${1 - density})`; 
                    } else {
                        cellDiv.style.background = `rgba(100, 116, 139, 0.5)`; 
                    }
                }
                rowDiv.appendChild(cellDiv);
            }
            grid.appendChild(rowDiv);
        }
    }
    
    log(msg, type='normal') {
        let ul = document.getElementById('log-list');
        let li = document.createElement('li');
        li.innerText = msg;
        if (type !== 'normal') li.className = type;
        ul.appendChild(li);
        ul.scrollTop = ul.scrollHeight;
    }
    
    updateDashboard() {
        document.getElementById('val-turn').innerText = `${this.turn > this.maxTurns ? this.maxTurns : this.turn}/${this.maxTurns}`;
        document.getElementById('val-attention').innerText = this.attention;
        let instEl = document.getElementById('val-instigator');
        if (this.identifiedInstigator) {
            instEl.innerText = `Prisoner #${this.identifiedInstigator}`;
            instEl.style.color = '#a855f7';
        } else {
            instEl.innerText = 'Unknown';
            instEl.style.color = 'var(--text-muted)';
        }
    }
}

let engine;
let autoRunInterval;

document.addEventListener('DOMContentLoaded', () => {
    engine = new Engine();
    
    document.getElementById('btn-step').addEventListener('click', () => {
        engine.step();
    });
    
    document.getElementById('btn-run').addEventListener('click', (e) => {
        let btn = e.target;
        if (autoRunInterval) {
            clearInterval(autoRunInterval);
            autoRunInterval = null;
            btn.innerText = 'Run Auto';
            btn.classList.remove('outline');
            btn.classList.add('secondary');
        } else {
            autoRunInterval = setInterval(() => {
                if (engine.turn <= engine.maxTurns) {
                    engine.step();
                } else {
                    clearInterval(autoRunInterval);
                    autoRunInterval = null;
                    btn.innerText = 'Run Auto';
                    btn.classList.remove('outline');
                    btn.classList.add('secondary');
                }
            }, 300);
            btn.innerText = 'Pause';
            btn.classList.remove('secondary');
            btn.classList.add('outline');
        }
    });
    
    document.getElementById('btn-reset').addEventListener('click', () => {
        if (autoRunInterval) {
            clearInterval(autoRunInterval);
            autoRunInterval = null;
            let btn = document.getElementById('btn-run');
            btn.innerText = 'Run Auto';
            btn.classList.remove('outline');
            btn.classList.add('secondary');
        }
        engine.reset();
    });
});
